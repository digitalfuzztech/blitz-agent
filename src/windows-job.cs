using System;
using System.IO;
using System.Diagnostics;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
public static class FactoryJob {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct Startup {
    public int size; public string reserved, desktop, title;
    public int x,y,w,h,cols,rows,fill,flags;
    public short show, reservedSize;
    public IntPtr reservedPtr, input, output, error;
  }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct StartupEx { public Startup startup; public IntPtr attributes; }
  [StructLayout(LayoutKind.Sequential)]
  struct ProcessInfo { public IntPtr process, thread; public uint pid, tid; }
  [StructLayout(LayoutKind.Sequential)]
  struct Accounting {
    public long user,kernel,periodUser,periodKernel;
    public uint faults,total,active,terminated;
  }
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
  static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta,
    bool inherit, uint flags, IntPtr env, string cwd, ref StartupEx startup, out ProcessInfo info);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attr, string name);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr data,int size);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int kind,out Accounting data,int size,IntPtr returned);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list,int count,int flags,ref IntPtr size);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list,uint flags,IntPtr attribute,IntPtr value,IntPtr size,IntPtr previous,IntPtr returned);
  [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
  [DllImport("kernel32.dll", SetLastError=true)] static extern uint WaitForSingleObject(IntPtr handle,uint time);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool TerminateJobObject(IntPtr job,uint code);
  [DllImport("kernel32.dll", SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr GetStdHandle(int which);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool SetHandleInformation(IntPtr handle,uint mask,uint flags);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr process,out uint code);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetProcessTimes(IntPtr process,out long created,out long exited,out long kernel,out long user);
  static void Check(bool ok) { if (!ok) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
  static void Publish(string path,string json) {
    string temp=path+".pending";
    using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write)) {
      var bytes=Encoding.UTF8.GetBytes(json); stream.Write(bytes,0,bytes.Length); stream.Flush(true);
    }
    File.Move(temp,path);
  }
  static string StopReason(IntPtr parent,string dir,Stopwatch clock,long remaining,int heartbeatLease) {
    if (parent==IntPtr.Zero || WaitForSingleObject(parent,0)!=258) return "controller-lost";
    if (clock.ElapsedMilliseconds>=remaining) return "timeout";
    if (DateTime.UtcNow-File.GetLastWriteTimeUtc(Path.Combine(dir,"controller.heartbeat"))>TimeSpan.FromMilliseconds(heartbeatLease))
      return "heartbeat-lost";
    if (File.Exists(Path.Combine(dir,"cancel"))) return "cancelled";
    return null;
  }
  public static void Run(string app,string command,string cwd,string dir,string id,uint controller,
    long deadline,int startupHold,int heartbeatLease,bool rejectJob,string[] paths,string[] hashes) {
    if (!System.Text.RegularExpressions.Regex.IsMatch(id,@"^[a-zA-Z0-9_-]{1,100}$"))
      throw new ArgumentException("Invalid execution identity");
    var clock=Stopwatch.StartNew();
    long remaining=deadline-DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    IntPtr parent=OpenProcess(0x00100000,false,controller);
    IntPtr job=CreateJobObject(IntPtr.Zero,null);
    ProcessInfo p=new ProcessInfo();
    IntPtr attributes=IntPtr.Zero, jobList=IntPtr.Zero;
    bool initialized=false;
    var held=new List<FileStream>();
    try {
      Check(job!=IntPtr.Zero);
      // Keep the verified files open with no write/delete sharing through completion.
      for (int i=0;i<paths.Length;i++) {
        var file=new FileStream(paths[i],FileMode.Open,FileAccess.Read,FileShare.Read);
        held.Add(file);
        using(var sha=SHA256.Create()) {
          string actual=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
          if (actual!=hashes[i]) throw new IOException("Launch file identity changed");
        }
      }
      // JOBOBJECT_EXTENDED_LIMIT_INFORMATION, LimitFlags at byte offset 16.
      int size=IntPtr.Size==8 ? 144 : 112;
      IntPtr limits=Marshal.AllocHGlobal(size);
      try {
        Marshal.Copy(new byte[size],0,limits,size);
        Marshal.WriteInt32(limits,16,0x2000);
        Check(SetInformationJobObject(job,9,limits,size));
      } finally { Marshal.FreeHGlobal(limits); }
      Startup s=new Startup { size=Marshal.SizeOf(typeof(StartupEx)), flags=0x100,
        input=GetStdHandle(-10), output=GetStdHandle(-11), error=GetStdHandle(-12) };
      foreach (IntPtr h in new[]{s.input,s.output,s.error}) Check(SetHandleInformation(h,1,1));
      IntPtr attributeSize=IntPtr.Zero;
      InitializeProcThreadAttributeList(IntPtr.Zero,1,0,ref attributeSize);
      Check(attributeSize!=IntPtr.Zero);
      attributes=Marshal.AllocHGlobal(attributeSize);
      Check(InitializeProcThreadAttributeList(attributes,1,0,ref attributeSize));
      initialized=true;
      jobList=Marshal.AllocHGlobal(IntPtr.Size);
      Marshal.WriteIntPtr(jobList,rejectJob ? new IntPtr(-1) : job);
      // PROC_THREAD_ATTRIBUTE_JOB_LIST assigns the process before CreateProcess returns.
      Check(UpdateProcThreadAttribute(attributes,0,new IntPtr(0x0002000D),jobList,new IntPtr(IntPtr.Size),IntPtr.Zero,IntPtr.Zero));
      StartupEx extended=new StartupEx { startup=s, attributes=attributes };
      string stop=StopReason(parent,dir,clock,remaining,heartbeatLease);
      if (stop!=null) return;
      Check(CreateProcess(app,new StringBuilder(command),IntPtr.Zero,IntPtr.Zero,true,0x08080004,
        IntPtr.Zero,cwd,ref extended,out p));
      long created,x,y,z;
      Check(GetProcessTimes(p.process,out created,out x,out y,out z));
      string identity="\"executionId\":\""+id+"\",\"pid\":"+p.pid+",\"created\":\""+created+"\"";
      Publish(Path.Combine(dir,"process.json"),"{"+identity+"}");
      long holdUntil=clock.ElapsedMilliseconds+startupHold;
      while (clock.ElapsedMilliseconds<holdUntil && StopReason(parent,dir,clock,remaining,heartbeatLease)==null) Thread.Sleep(30);
      stop=StopReason(parent,dir,clock,remaining,heartbeatLease);
      bool resumed=stop==null;
      if (!resumed) Check(TerminateJobObject(job,125));
      else Check(ResumeThread(p.thread)!=UInt32.MaxValue);
      for (;;) {
        Accounting a;
        Check(QueryInformationJobObject(job,1,out a,Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero));
        if (a.active==0) break;
        if (stop==null) {
          stop=StopReason(parent,dir,clock,remaining,heartbeatLease);
          if (stop!=null) Check(TerminateJobObject(job,125));
        }
        Thread.Sleep(30);
      }
      uint code; Check(GetExitCodeProcess(p.process,out code));
      Publish(Path.Combine(dir,"receipt.json"),"{"+identity+",\"version\":2,\"activeProcesses\":0,\"exitCode\":"+code+
        ",\"resumed\":"+(resumed?"true":"false")+",\"terminated\":"+(stop!=null?"true":"false")+
        ",\"reason\":\""+(stop??"exited")+"\"}");
    } finally {
      if (initialized) DeleteProcThreadAttributeList(attributes);
      if (attributes!=IntPtr.Zero) Marshal.FreeHGlobal(attributes);
      if (jobList!=IntPtr.Zero) Marshal.FreeHGlobal(jobList);
      if (p.thread!=IntPtr.Zero) CloseHandle(p.thread);
      if (p.process!=IntPtr.Zero) CloseHandle(p.process);
      if (job!=IntPtr.Zero) CloseHandle(job);
      if (parent!=IntPtr.Zero) CloseHandle(parent);
      foreach (var file in held) file.Dispose();
    }
  }
}

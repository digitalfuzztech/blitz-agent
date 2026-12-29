import fs from 'node:fs';
  import {spawn} from 'node:child_process';
  const [directory, mode, ...args] = process.argv.slice(2);
  const input = fs.readFileSync(0, 'utf8');
  if (mode === 'flood') {
    process.stdout.write(Buffer.alloc(1200000, 97));
    setInterval(()=>{},1000);
  } else if (mode === 'linger') {
    const child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], {stdio:'ignore'});
    fs.writeFileSync(directory + '/child.pid', String(child.pid));
    setInterval(()=>{},1000);
  } else {
    if (mode === 'malformed') console.log('{broken');
    const payload = mode === 'invalid' ? {status:'wrong'} : {status:'ok'};
    if (mode !== 'missing-output') fs.writeFileSync(directory + '/final.json', JSON.stringify(payload));
    fs.writeFileSync(directory + '/input.json', JSON.stringify({input,args}));
    console.log(JSON.stringify({type:'thread.started',thread_id:'11111111-2222-3333-4444-555555555555'}));
    if (mode === 'tool') console.log(JSON.stringify({type:'item.completed',item:{type:'command_execution'}}));
    console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:JSON.stringify(payload)}}));
    if (mode !== 'missing-event') console.log(JSON.stringify({type:'turn.completed'}));
    console.error('separate stderr');
    if (mode === 'nonzero') process.exitCode = 7;
  }

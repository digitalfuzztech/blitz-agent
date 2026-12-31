import { randomUUID } from 'node:crypto'
import type { FactoryStore } from './store.ts'
import { assert } from './contract.ts'
import { digest } from './execution-adapter.ts'

export function webState(store: FactoryStore) {
  const db = store.db
  try {db.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS web_conversations (
      id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), title TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS web_requests (
      id TEXT PRIMARY KEY, conversation TEXT NOT NULL REFERENCES web_conversations(id), text TEXT NOT NULL,
      created TEXT NOT NULL, status TEXT NOT NULL, issue TEXT
    );
    CREATE TABLE IF NOT EXISTS web_attachments (
      id TEXT PRIMARY KEY, conversation TEXT NOT NULL REFERENCES web_conversations(id), name TEXT NOT NULL,
      kind TEXT NOT NULL, hash TEXT NOT NULL, bytes BLOB NOT NULL
    );
    COMMIT;
  `)} catch (error) {
    if(db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
  function conversation(project: string, id: string) {
    const row = db.prepare('SELECT id, title, created FROM web_conversations WHERE project=? AND id=?').get(project, id)
    assert(row, 'CONVERSATION_NOT_FOUND', 'Conversation is unavailable in this project.')
    return row
  }
  return {
    list(project: string) {
      return db.prepare('SELECT id, title, created FROM web_conversations WHERE project=? ORDER BY created DESC, id').all(project)
    },
    create(project: string, title: string) {
      const id = randomUUID()
      db.prepare('INSERT INTO web_conversations VALUES (?, ?, ?, ?)').run(id, project, title, new Date().toISOString())
      return conversation(project, id)
    },
    read(project: string, id: string) {
      return {...conversation(project, id),
        requests: db.prepare('SELECT id,text,created,status,issue FROM web_requests WHERE conversation=? ORDER BY created,id').all(id),
        attachments: db.prepare('SELECT id,name,kind,hash,length(bytes) AS size FROM web_attachments WHERE conversation=? ORDER BY rowid')
          .all(id).map(row=>({...row,projectId:project,conversationId:id,status:'stored',processing:'unsupported',validation:'format-signature'}))}
    },
    rename(project: string, id: string, title: string) {
      conversation(project,id)
      db.prepare('UPDATE web_conversations SET title=? WHERE project=? AND id=?').run(title,project,id)
      return conversation(project,id)
    },
    request(project: string, id: string, task: string, text: string) {
      conversation(project,id)
      db.prepare('INSERT INTO web_requests VALUES (?, ?, ?, ?, ?, NULL)').run(task,id,text,new Date().toISOString(),'submitting')
    },
    report(task: string, status: string, issue?: string) {
      db.prepare('UPDATE web_requests SET status=?, issue=? WHERE id=?').run(status,issue??null,task)
    },
    attach(project: string, id: string, name: string, bytes: Buffer) {
      conversation(project,id)
      assert(bytes.length>0 && bytes.length<=2*1024*1024,'ATTACHMENT_LIMIT','Limit attachments to 2 MiB each.')
      const ext = name.toLowerCase().split('.').at(-1)
      const kind = ext==='png' && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a' ? 'image/png' :
        ['jpg','jpeg'].includes(ext??'') && bytes.subarray(0,3).toString('hex')==='ffd8ff' ? 'image/jpeg' :
        ext==='pdf' && bytes.subarray(0,5).toString()==='%PDF-' ? 'application/pdf' :
        ['txt','md'].includes(ext??'') && Buffer.from(bytes.toString('utf8')).equals(bytes) && !bytes.includes(0) ? 'text/plain' : null
      assert(kind,'ATTACHMENT_TYPE','Use a supported PNG, JPEG, PDF, TXT or Markdown file.')
      const count = db.prepare('SELECT count(*) AS n FROM web_attachments WHERE conversation=?').get(id)
      assert(Number(count?.n)<10,'ATTACHMENT_LIMIT','Limit each conversation to ten attachments.')
      db.prepare('INSERT INTO web_attachments VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(),id,name,kind,digest(bytes),bytes)
      return this.read(project,id)
    }
  }
}

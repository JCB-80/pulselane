import { randomBytes } from 'node:crypto';
import { normalizeNickname } from '../src/services/IdentityRules.ts';
import { SocialOAuth } from './social-oauth.mjs';
import { check, hash } from './score-check.mjs';

// Only verified, named sessions may enter the existing league.
export class Accounts {
  constructor(league,options) {
    this.oauth=new SocialOAuth(options);
    this.league=league;
    this.db=league.db;
    this.db.exec(`CREATE TABLE IF NOT EXISTS identities (
      subject TEXT PRIMARY KEY, provider TEXT NOT NULL,
      member TEXT UNIQUE REFERENCES members(id),
      session TEXT UNIQUE, expires INTEGER NOT NULL
    )`);
  }

  current(token) {
    check(token,'unauthorized');
    const row=this.db.prepare(`SELECT i.*, json_extract(m.data,'$.name') nickname
      FROM identities i LEFT JOIN members m ON m.id=i.member
      WHERE i.session=? AND i.expires>?`).get(hash(token),Date.now());
    check(row,'unauthorized');
    return row;
  }

  profile(token) {
    const {member,provider,nickname}=this.current(token);
    return {userId:member??'',provider,nickname:nickname??''};
  }

  issue({subject,provider}) {
    const token=randomBytes(32).toString('hex');
    const digest=hash(token);
    this.db.prepare(`INSERT INTO identities (subject,provider,session,expires) VALUES (?,?,?,?)
      ON CONFLICT(subject) DO UPDATE SET session=excluded.session,expires=excluded.expires`)
      .run(subject,provider,digest,Date.now()+30*86400000);
    this.db.prepare('UPDATE members SET auth=? WHERE id=(SELECT member FROM identities WHERE subject=?)')
      .run(digest,subject);
    return {token,...this.profile(token)};
  }

  name(token,{name,legacy}) {
    const row=this.current(token);
    const nickname=normalizeNickname(name);
    check(nickname,'invalid_nickname');
    let id=row.member;
    // A valid pre-upgrade league secret can migrate an unclaimed wallet once.
    // It can never sign a user in or replace a bound account.
    if (!id && typeof legacy==='string' && /^[a-f0-9]{64}$/.test(legacy)) {
      id=this.db.prepare(`SELECT id FROM members m WHERE auth=?
        AND NOT EXISTS (SELECT 1 FROM identities i WHERE i.member=m.id)`).get(hash(legacy))?.id;
    }
    if(id) {
      this.db.prepare("UPDATE members SET auth=?, data=json_set(data,'$.name',?) WHERE id=?")
        .run(row.session,nickname,id);
    } else {
      id=this.league.createMember(nickname,Date.now(),row.session);
    }
    if(!row.member) this.db.prepare('UPDATE identities SET member=? WHERE subject=?').run(id,row.subject);
    return this.profile(token);
  }

  handle(token,body) {
    check(typeof body?.action==='string');
    switch(body.action) {
      case 'auth.begin': return this.oauth.begin(body);
      case 'auth.finish': return this.league.transaction(()=>this.issue(this.oauth.finish(token,body.ticket)));
      case 'auth.restore': return this.profile(token);
      case 'auth.nickname': return this.league.transaction(()=>this.name(token,body));
      case 'auth.logout':
        this.db.prepare('UPDATE identities SET session=NULL,expires=0 WHERE session=?').run(this.current(token).session);
        return {};
    }
    check(body?.action!=='join','unauthorized');
    const row=this.current(token);
    check(row.member && row.nickname,'nickname_required');
    check(!('name' in body),'server_owned');
    return this.league.handle(token,body);
  }
}

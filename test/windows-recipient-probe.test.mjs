// Temporary CI diagnosis on a newly-created synthetic local repository.
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
test('Windows synthetic Git environment diagnosis',{skip:process.platform!=='win32'},t=>{
  const repo=mkdtempSync(join(tmpdir(),'recipient-git-probe-'));
  t.after(()=>rmSync(repo,{recursive:true,force:true}));
  const init=spawnSync('git',['init','--quiet',repo]);
  if(init.status!==0) throw Error('synthetic init failed');
  const base=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|systemdrive|pathext)$/i.test(k)));
  const osEnv=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|systemdrive|pathext|comspec|temp|tmp|home|userprofile|homedrive|homepath|localappdata|appdata|programfiles|programfiles\(x86\)|programw6432)$/i.test(k)));
  const flags={GIT_CONFIG_NOSYSTEM:'1',GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0',LC_ALL:'C'};
  for (const [name,env] of Object.entries({original:{...base,...flags,GIT_CONFIG_GLOBAL:devNull},portableNull:{...base,...flags,GIT_CONFIG_GLOBAL:'/dev/null'},osAndWinNull:{...osEnv,...flags,GIT_CONFIG_GLOBAL:devNull},osAndPortableNull:{...osEnv,...flags,GIT_CONFIG_GLOBAL:'/dev/null'},osAndMissing:{...osEnv,...flags,GIT_CONFIG_GLOBAL:join(repo,'missing.gitconfig')}})) {
    const p=spawnSync('git',['--no-pager','--no-replace-objects','-c','protocol.allow=never','-c','core.fsmonitor=false','-C',repo,'rev-parse','--show-prefix'],{env,encoding:'utf8',timeout:5000});
    const e=p.stderr??'';
    const cls=/home.*(not set|not defined)|unable to set up .*home/i.test(e)?'home':/config|device|invalid argument/i.test(e)?'config-or-device':/unsafe|dubious/i.test(e)?'ownership':/could not determine|could not find|unable to access|no such/i.test(e)?'missing-os-path':e?'other-redacted':'none';
    t.diagnostic('probe '+name+' rev-parse status='+p.status+' spawn='+(p.error?.code??'ok')+' category='+cls);
  }
});

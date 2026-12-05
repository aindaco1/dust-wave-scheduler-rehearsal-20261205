import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const receipt = JSON.parse(await readFile('.dust-wave/install.json', 'utf8'));
const settings = receipt.settings;
const product = receipt.product;
const commerce = product === 'pool' || product === 'store';
if (!['portfolio', 'scheduler', 'pool', 'store'].includes(product) ||
    process.env.GITHUB_REPOSITORY?.toLowerCase() !== (settings.owner + '/' + settings.repo).toLowerCase() ||
    !/^[a-f\d]{40}$/.test(process.env.GITHUB_SHA) ||
    !/^dust-wave-setup-[a-f\d-]{36}$/.test(process.env.GITHUB_REF_NAME) ||
    process.env.GITHUB_RUN_ATTEMPT !== '1') throw Error('The setup tag or repository does not match this starter.');

const config = commerce ? 'worker/wrangler.deploy.json' : product === 'portfolio' ? 'worker/wrangler.jsonc' : 'wrangler.jsonc';
const toolsDir = join(process.env.RUNNER_TEMP, 'dw-wrangler');
const cli = join(toolsDir, 'node_modules/wrangler/bin/wrangler.js');
function run(cmd, args, env, sensitive = false) {
  const child = spawnSync(cmd, args, { stdio: sensitive ? 'ignore' : 'inherit', env, timeout: 600000 });
  if (child.error || child.status !== 0) throw Error(sensitive
    ? 'Cloudflare rejected this deployment. Check token, storage and domain permissions before retrying.'
    : 'The starter build did not finish.');
}
if (process.argv[2] === 'build') {
  run('npm', ['ci', ...(commerce ? ['--prefix', 'worker'] : []), '--no-audit', '--no-fund']);
  if (commerce) run(process.execPath, ['scripts/prepare-worker.mjs']);
  if (product === 'scheduler') run(process.execPath, ['scripts/build.mjs']);
  run('npm', ['install','--prefix',toolsDir, '--no-audit','--no-fund','wrangler@4.171.0']);
  run(process.execPath, [cli,'deploy','--dry-run','--config',config], {...process.env, WRANGLER_SEND_METRICS:'false'});
} else if (process.argv[2] === 'deploy') {
  const setup = JSON.parse(process.env.DUST_WAVE_SETUP);
  const token = process.env.DUST_WAVE_CLOUDFLARE_TOKEN;
  delete process.env.DUST_WAVE_SETUP;
  delete process.env.DUST_WAVE_CLOUDFLARE_TOKEN;
  const spec = JSON.parse(await readFile(config, 'utf8'));
  const id = createHash('sha256').update(process.env.GITHUB_REPOSITORY.toLowerCase()).digest('hex');
  if (!token || setup.head !== process.env.GITHUB_SHA || setup.tag !== process.env.GITHUB_REF_NAME ||
      !/^[a-f\d]{32}$/i.test(setup.account) || spec.name !== settings.workerName || !setup.secrets ||
      (product === 'store' && !spec.r2_buckets?.some(b=>b.binding==='STORE_DOWNLOADS' && b.bucket_name===setup.bucket)) ||
      (product === 'portfolio' && !spec.d1_databases?.some(b=>b.binding==='DB' && b.database_id===setup.database)))
    throw Error('The setup settings and verified starter differ.');
  async function cloudflare(resource, allowMissing = false) {
    const url = 'https://api.cloudflare.com/client/v4/accounts/' + setup.account + '/workers/scripts/' + encodeURIComponent(spec.name) + resource;
    const response = await fetch(url, { headers: {Authorization: 'Bearer ' + token}, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (response.status === 404 && allowMissing) return null;
    if (!response.ok) throw Error('Cloudflare could not confirm the current Worker. Check the setup token.');
    const body = await response.json();
    if (body.success !== true || !body.result) throw Error('Cloudflare returned an unconfirmed Worker identity.');
    return body.result;
  }
  async function assertPreviousDeployment() {
    const live = await cloudflare('/settings', true);
    if (!setup.previous && !live) return;
    if (!setup.previous || !live?.bindings?.some(b => b.name === 'DUST_WAVE_INSTALL_ID' && b.text === id))
      throw Error('Another deployment now uses this Worker name. Review it before continuing.');
    if ((await cloudflare('/deployments')).deployments?.[0]?.id !== setup.previous)
      throw Error('The active Worker deployment changed during setup.');
  }
  spec.vars = {...spec.vars, DUST_WAVE_INSTALL_ID:id, DUST_WAVE_RELEASE_SHA:setup.head, DUST_WAVE_SETUP_RUN:process.env.GITHUB_RUN_ID};
  spec.account_id = setup.account;
  const credentials = await mkdtemp(join(tmpdir(),'dw-bindings-'));
  const secretFile = join(credentials,'bindings.json');
  try {
    await writeFile(secretFile, JSON.stringify(setup.secrets), {mode:0o600});
    await writeFile(config, JSON.stringify(spec));
    const env={...process.env,CLOUDFLARE_ACCOUNT_ID:setup.account,CLOUDFLARE_API_TOKEN:token,WRANGLER_SEND_METRICS:'false',CI:'true'};
    await assertPreviousDeployment();
    if (product==='portfolio') run(process.execPath,[cli,'d1','migrations','apply','DB','--remote','--config',config],env,true);
    if (product==='portfolio') await assertPreviousDeployment();
    run(process.execPath,[cli,'deploy','--config',resolve(config),'--secrets-file',secretFile],env,true);
  } finally {
    await rm(credentials,{recursive:true,force:true});
  }
} else throw Error('Unknown setup action.');

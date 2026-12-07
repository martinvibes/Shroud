// What the pool operator can do, from the command line.
//
//   node scripts/operator.ts status [0xAccount]     the pools, and one account's flags
//   node scripts/operator.ts verify 0xAccount       let an account send over the first threshold
//   node scripts/operator.ts unverify 0xAccount
//   node scripts/operator.ts freeze 0xAccount       stop an account paying and withdrawing
//   node scripts/operator.ts unfreeze 0xAccount
//   node scripts/operator.ts pause | unpause        stop or resume deposits and hidden payments
//
//   --pool USDG    one pool only; the default is every pool
//   --broadcast    send the transactions; without it the script only says what it would send
//   --local        the local fork set up by dev-fork.ts
//
// Each pool keeps its own flags, so an account verified in one pool is not verified in another.
import { getAddress, type Address } from 'viem';
import { ShroudPoolAbi } from '../src/abi/ShroudPool.ts';
import { readAccount, readPool } from '../src/wallet.ts';
import { broadcast, fail, open, option } from './signer.ts';

const ACTIONS: Record<string, { fn: 'setVerified' | 'setFrozen' | 'setPaused'; value: boolean; account: boolean }> = {
  verify: { fn: 'setVerified', value: true, account: true },
  unverify: { fn: 'setVerified', value: false, account: true },
  freeze: { fn: 'setFrozen', value: true, account: true },
  unfreeze: { fn: 'setFrozen', value: false, account: true },
  pause: { fn: 'setPaused', value: true, account: false },
  unpause: { fn: 'setPaused', value: false, account: false },
};

const [command, target] = process.argv.slice(2).filter((a) => !a.startsWith('--') && a !== option('--pool'));
if (!command || (command !== 'status' && !ACTIONS[command])) fail('Usage: node scripts/operator.ts status|verify|unverify|freeze|unfreeze|pause|unpause [0xAccount] [--pool SYMBOL] [--broadcast]');

const { deployment, publicClient, wallet } = open();
const only = option('--pool');
const pools = deployment.pools.filter((p) => !only || p.symbol === only);
if (pools.length === 0) fail('There is no ' + only + ' pool. The pools are: ' + deployment.pools.map((p) => p.symbol).join(', ') + '.');
const account = target ? getAddress(target.toLowerCase()) : undefined;
const yes = (b: boolean) => (b ? 'yes' : 'no');

if (command === 'status') {
  for (const p of pools) {
    const pool = await readPool(publicClient, p.address);
    console.log(p.symbol + (p.test ? ' (test dollars)' : '') + '  ' + p.address + '  paused: ' + yes(pool.paused));
    if (account) {
      const a = await readAccount(publicClient, p.address, account);
      console.log('  ' + account + '  account opened: ' + yes(a.registered) + ', verified: ' + yes(a.verified) + ', frozen: ' + yes(a.frozen));
    }
  }
  process.exit(0);
}

const action = ACTIONS[command];
if (action.account && !account) fail('Give the account to ' + command + ', for example: node scripts/operator.ts ' + command + ' 0x…');
const operator = wallet.account!.address;
for (const p of pools) {
  const args = action.account ? [account as Address, action.value] : [action.value];
  const what = command + (account ? ' ' + account : '') + ' in the ' + p.symbol + ' pool';
  if (!broadcast) {
    console.log('would ' + what);
    continue;
  }
  const hash = await wallet.writeContract({ address: p.address, abi: ShroudPoolAbi, functionName: action.fn, args: args as never, account: wallet.account!, chain: wallet.chain });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') fail('Failed to ' + what + '. Is ' + operator + ' the operator of this pool?');
  console.log('done: ' + what + '  (' + hash + ')');
}
if (!broadcast) console.log('\nNothing was sent. Run again with --broadcast.');
process.exit(0);

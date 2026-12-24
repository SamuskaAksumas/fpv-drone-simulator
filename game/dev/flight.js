import { fly } from './autopilot.js';
// arg: id:speed:limit[:shot,shot] joined with +
export default async ({ game, log, png, arg }) => {
  for (const a of arg.split('+')) {
    const [id, v = 5, limit = 120, sh] = a.split(':');
    const r = await fly(game, id, {
      v: +v,
      limit: +limit,
      shots: sh ? sh.split(',').map(Number) : null,
      png,
    });
    if (r.stuck && r.stuck.length > 5) r.stuck.length = 5;
    await log(r);
  }
};

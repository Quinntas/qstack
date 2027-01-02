// Turns a recording into a short clip: the still parts are cut, and it comes out as an MP4 and as a GIF, because GitHub
// does not play a linked video inside a private repository. Needs ffmpeg.
import { spawnSync } from 'node:child_process';
import { rmSync, statSync } from 'node:fs';
import { UserError } from './lib.mjs';

const LIMITS = { seconds: 12, bytes: 1_500_000 };
// The largest change of brightness between two frames, of 255. Video noise stays under it, one moved row does not.
const MOVED = 24;
const BEFORE = 0.3;
const AFTER = 0.6;

function run(tool, args) {
  const result = spawnSync(tool, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  if (result.error?.code === 'ENOENT') throw new UserError(`${tool} is not installed. Clips need ffmpeg on PATH; pictures do not.`);
  if (result.status) throw new UserError(`${tool} failed: ${result.stderr.trim().split('\n').slice(-3).join('\n')}`);
  return result;
}

const length = (file) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).stdout);

/** When something moved, in seconds, from the brightness report of ffmpeg. */
export function movesIn(report, threshold = MOVED) {
  const moves = [];
  let at = 0;
  for (const line of report.split('\n')) {
    const time = line.match(/pts_time:([\d.]+)/);
    if (time) at = Number(time[1]);
    const change = line.match(/signalstats\.YMAX=([\d.]+)/);
    if (change && Number(change[1]) >= threshold) moves.push(at);
  }
  return moves;
}

/** The parts to keep: each movement with a little before it and a pause after it. */
export function partsToKeep(moves, total, from = 0) {
  const parts = [];
  for (const at of moves) {
    const start = Math.max(from, at - BEFORE);
    const end = Math.min(total, at + AFTER);
    const last = parts.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end); else parts.push([start, end]);
  }
  return parts;
}

/** Writes `<output>.mp4` and `<output>.gif`, or throws and leaves neither. `limits` is `proof.clip` of the config, `from` skips
 * the seconds in which the page was still loading. */
export function makeClip(input, output, limits, from = 0) {
  const { seconds: maxSeconds, bytes: maxBytes } = { ...LIMITS, ...limits };
  try { return encode(input, output, maxSeconds, maxBytes, from); } catch (error) {
    for (const kind of ['mp4', 'gif']) rmSync(`${output}.${kind}`, { force: true });
    throw error;
  }
}

function encode(input, output, maxSeconds, maxBytes, from) {
  const total = length(input);
  const report = run('ffmpeg', ['-hide_banner', '-i', input, '-vf',
    'scale=640:-2,format=gray,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=-', '-an', '-f', 'null', '-']).stdout;
  const parts = partsToKeep(movesIn(report).filter((at) => at >= from), total, from);
  if (!parts.length) throw new UserError(`Nothing moves in ${input}. Use a picture instead.`);
  const keep = parts.map(([start, end]) => `between(t,${start.toFixed(3)},${end.toFixed(3)})`).join('+');
  const mp4 = `${output}.mp4`;
  const gif = `${output}.gif`;
  run('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-an', '-vf',
    `select='${keep}',setpts=N/FRAME_RATE/TB,scale='trunc(min(1280,iw)/2)*2':-2`, '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
  const seconds = length(mp4);
  if (seconds > maxSeconds) {
    throw new UserError(`The clip has ${seconds.toFixed(1)}s and the limit is ${maxSeconds}s. Show one thing: record fewer steps.`);
  }
  let bytes = 0;
  for (const [width, fps] of [[800, 15], [640, 12], [480, 8]]) {
    run('ffmpeg', ['-y', '-loglevel', 'error', '-i', mp4, '-vf',
      `fps=${fps},scale='min(${width},iw)':-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, gif]);
    bytes = statSync(gif).size;
    if (bytes <= maxBytes) return { mp4, gif, seconds, bytes };
  }
  throw new UserError(`The GIF has ${(bytes / 1e6).toFixed(1)} MB and the limit is ${maxBytes / 1e6} MB. Record fewer steps, or raise \`proof.clip.bytes\` when the whole screen always moves, as in a game.`);
}

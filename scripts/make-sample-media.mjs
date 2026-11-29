// Makes the made-up songs, photos and videos that the end to end tests of the Mac app read.
//
// Usage: node scripts/make-sample-media.mjs
// It writes e2e/electron/media/, which holds:
//   Music/Song 1.m4a to Song 8.m4a    30 seconds of silence each, so no test is heard
//   Pictures/Photo 1.png to Photo 8.png  Photo 1 is white and Photo 2 is black, the others are
//                                        bands of colour
//   Movies/Video 1.mp4                30 seconds with no sound, a key frame each second
//   Movies/Video 2.mp4                10 seconds, the same way
//   Outside.m4a                       a song that lies outside the three folders, which no
//                                     address of the Mac app may reach
// It runs on a Mac only, because it uses two tools of macOS: `afconvert` turns the songs into
// AAC, and `swift` runs a short program that writes the videos with AVFoundation. The files are
// committed, so the script is needed only to make them again. Each run writes the same songs and
// photos, and videos that differ only in the dates that AVFoundation writes into them.

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'e2e', 'electron', 'media');

const SONG_COUNT = 8;
const SONG_SECONDS = 30;
// A low rate of samples is enough for silence, and it keeps the source file small.
const SAMPLE_RATE = 8000;

const PHOTO_COUNT = 8;
const PHOTO_SIZE = { width: 1280, height: 800 };
// The two colours of the bands of each photo from Photo 3 on, as red, green and blue.
const PHOTO_BANDS = [
  [
    [222, 94, 60],
    [250, 200, 80],
  ],
  [
    [40, 120, 200],
    [140, 210, 240],
  ],
  [
    [50, 150, 90],
    [200, 230, 120],
  ],
  [
    [120, 70, 170],
    [230, 150, 210],
  ],
  [
    [30, 40, 70],
    [90, 120, 160],
  ],
  [
    [200, 200, 200],
    [90, 90, 90],
  ],
];

const VIDEOS = [
  { name: 'Video 1', seconds: 30 },
  { name: 'Video 2', seconds: 10 },
];

// The program that writes one video. It draws a colour that changes each second and a white
// square that crosses the picture once a second, so a jump in the video can be seen. The video
// is H.264 in MP4 with its index at the start and a key frame each second, so a jump is quick.
const VIDEO_PROGRAM = String.raw`
import AVFoundation
import CoreGraphics
import CoreVideo

let arguments = CommandLine.arguments
let output = URL(fileURLWithPath: arguments[1])
let seconds = Int(arguments[2]) ?? 1
let width = 320
let height = 180
let framesPerSecond: Int32 = 10
try? FileManager.default.removeItem(at: output)
let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: width,
  AVVideoHeightKey: height,
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: 40_000,
    AVVideoMaxKeyFrameIntervalKey: Int(framesPerSecond),
  ],
])
let adaptor = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: input,
  sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32ARGB,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
  ])
writer.add(input)
writer.shouldOptimizeForNetworkUse = true
writer.startWriting()
writer.startSession(atSourceTime: .zero)
for frame in 0..<(seconds * Int(framesPerSecond)) {
  while !input.isReadyForMoreMediaData { usleep(1000) }
  var made: CVPixelBuffer?
  guard let pool = adaptor.pixelBufferPool else { fatalError("No pixel buffer pool") }
  CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made)
  guard let buffer = made else { fatalError("No pixel buffer") }
  CVPixelBufferLockBaseAddress(buffer, [])
  guard let context = CGContext(
    data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height,
    bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue)
  else { fatalError("No context") }
  let share = CGFloat((frame / Int(framesPerSecond)) % 6) / 6
  context.setFillColor(CGColor(red: 0.2 + 0.6 * share, green: 0.4, blue: 0.8 - 0.6 * share, alpha: 1))
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))
  context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
  let x = CGFloat(frame % Int(framesPerSecond)) / CGFloat(framesPerSecond) * CGFloat(width - 40)
  context.fill(CGRect(x: x, y: 70, width: 40, height: 40))
  CVPixelBufferUnlockBaseAddress(buffer, [])
  adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(frame), timescale: framesPerSecond))
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status != .completed { fatalError("The video was not written: \(String(describing: writer.error))") }
`;

/** Gives a WAV file of silence, with one channel of 16 bit samples. */
function silentWav(seconds) {
  const bytes = seconds * SAMPLE_RATE * 2;
  const wav = Buffer.alloc(44 + bytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + bytes, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(bytes, 40);
  return wav;
}

/** Gives one chunk of a PNG file: its length, its type, its data and the check sum of the last two. */
function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, sum]);
}

/**
 * Gives a PNG file whose every row is the same: each pixel takes the colour that `colourAt`
 * gives for its column. Each row after the first says that it repeats the row above, so the
 * file stays small.
 */
function png({ width, height }, colourAt) {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) {
    row.set(colourAt(x / (width - 1)), 1 + x * 3);
  }
  // Filter 2 adds the row above, so a row of zeros repeats it.
  const repeat = Buffer.alloc(1 + width * 3);
  repeat[0] = 2;
  const pixels = Buffer.concat([row, ...Array.from({ length: height - 1 }, () => repeat)]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // 8 bits a channel, true colour, the usual compression and filters, and no interlace.
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(pixels, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The colour of a photo at a share of its width, from 0 at the left to 1 at the right. */
function photoColour(number, share) {
  if (number === 1) return [255, 255, 255];
  if (number === 2) return [0, 0, 0];
  const [left, right] = PHOTO_BANDS[number - 3];
  // Eight bands, from one colour to the other and back.
  const band = Math.floor(share * 8) % 2;
  return band === 0 ? left : right;
}

/** Writes a song of silence as AAC in an M4A file, through a WAV file in `work`. */
function writeSong(work, file) {
  const wav = join(work, 'silence.wav');
  writeFileSync(wav, silentWav(SONG_SECONDS));
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '16000', wav, file]);
}

const work = mkdtempSync(join(tmpdir(), 'symple-sample-media-'));
try {
  rmSync(OUT, { recursive: true, force: true });
  for (const folder of ['Music', 'Pictures', 'Movies']) {
    mkdirSync(join(OUT, folder), { recursive: true });
  }

  for (let number = 1; number <= SONG_COUNT; number++) {
    writeSong(work, join(OUT, 'Music', `Song ${number}.m4a`));
  }
  writeSong(work, join(OUT, 'Outside.m4a'));

  for (let number = 1; number <= PHOTO_COUNT; number++) {
    const file = join(OUT, 'Pictures', `Photo ${number}.png`);
    writeFileSync(
      file,
      png(PHOTO_SIZE, (share) => photoColour(number, share)),
    );
  }

  const program = join(work, 'video.swift');
  writeFileSync(program, VIDEO_PROGRAM);
  for (const { name, seconds } of VIDEOS) {
    // AVFoundation leaves a first copy of the file beside it, so the video is written in the
    // work folder and only the finished file is copied.
    const written = join(work, `${name}.mp4`);
    execFileSync('swift', [program, written, String(seconds)], { stdio: 'inherit' });
    copyFileSync(written, join(OUT, 'Movies', `${name}.mp4`));
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(`The sample media are in ${OUT}.`);

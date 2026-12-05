// PROTOTYPE, throwaway: the reel as one plan of timed parts, a hook image trimmed to its lettering, and a download
// made in this browser by playing the plan into a canvas and recording it (MediaRecorder, real time). The real build
// encodes with WebCodecs instead; what it draws, and when, is the same.

export type Sub = { from: number; to: number; text: string };
export type Plan = {
  clips: { url: string; at: number; dur: number }[];
  clipsEnd: number;
  total: number;
  // pos: centre in % of the frame; size: width in % of the frame. img: the trimmed lettering; text: the mock look.
  hook: { to: number; img: string | null; text: string; pos: { x: number; y: number }; size: number } | null;
  logo: { url: string; from: number } | null;
  badge: { from: number; phone: string; bg: string } | null;
  subs: Sub[];
  end: { bg: string; accent: string; logo: string | null; name: string; tagline: string; phone: string | null; email: string; website: string } | null;
  music: { url: string; seconds: number } | null;
};

// ---- A see-through hook image, cut down to its lettering, so it can be placed and sized by what you see ----

const trimmed = new Map<string, Promise<string>>();
export function trimTransparent(url: string): Promise<string> {
  let p = trimmed.get(url);
  if (!p) {
    p = loadImage(url).then((img) => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
      let x0 = width, y0 = height, x1 = -1, y1 = -1;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++)
          if (data[(y * width + x) * 4 + 3] > 12) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
      if (x1 < 0) return url;
      const pad = Math.round(width * 0.01);
      x0 = Math.max(0, x0 - pad);
      y0 = Math.max(0, y0 - pad);
      x1 = Math.min(width - 1, x1 + pad);
      y1 = Math.min(height - 1, y1 + pad);
      const out = document.createElement("canvas");
      out.width = x1 - x0 + 1;
      out.height = y1 - y0 + 1;
      out.getContext("2d")!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
      return out.toDataURL("image/png");
    });
    trimmed.set(url, p);
  }
  return p;
}

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error(`Couldn't load ${url}`));
    img.src = url;
  });

// ---- The download ----

const W = 720;
const H = 1280;
const cq = W / 100; // 1cqw, as the previews size things

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > max && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function cover(g: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number) {
  const k = Math.max(W / sw, H / sh);
  g.drawImage(src, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
}

function contain(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  g.drawImage(img, x + (w - img.naturalWidth * k) / 2, y + (h - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
}

type Imgs = { hook: HTMLImageElement | null; logo: HTMLImageElement | null; endLogo: HTMLImageElement | null };

function drawOverlay(g: CanvasRenderingContext2D, p: Plan, t: number, im: Imgs) {
  const font = (px: number, weight = 700) => `${weight} ${px}px Inter, system-ui, sans-serif`;
  g.textBaseline = "alphabetic";
  if (p.hook && t < p.hook.to) {
    const w = (W * p.hook.size) / 100;
    const cx = (W * p.hook.pos.x) / 100;
    const cy = (H * p.hook.pos.y) / 100;
    if (im.hook) {
      const h = (w * im.hook.naturalHeight) / im.hook.naturalWidth;
      g.drawImage(im.hook, cx - w / 2, cy - h / 2, w, h);
    } else {
      const px = 8.5 * cq * (p.hook.size / 100);
      g.font = font(px, 900);
      const lines = wrap(g, p.hook.text.toUpperCase(), w);
      g.textAlign = "center";
      g.lineJoin = "round";
      lines.forEach((l, i) => {
        const y = cy - ((lines.length - 1) * px * 0.95) / 2 + i * px * 0.95 + px * 0.35;
        g.lineWidth = px * 0.12;
        g.strokeStyle = "#111";
        g.strokeText(l, cx, y);
        g.fillStyle = "#fff";
        g.fillText(l, cx, y);
      });
    }
  }
  if (t < p.clipsEnd) {
    if (p.logo && im.logo && t >= p.logo.from) {
      const s = 13 * cq;
      const pad = cq;
      g.fillStyle = "rgba(255,255,255,.9)";
      roundRect(g, W - 3 * cq - s - 2 * pad, 3 * cq, s + 2 * pad, s + 2 * pad, cq);
      contain(g, im.logo, W - 3 * cq - s - pad, 3 * cq + pad, s, s);
    }
    if (p.badge && t >= p.badge.from) {
      const px = 3.4 * cq;
      g.font = font(px);
      const lines = ["Give Us a Call", p.badge.phone];
      const tw = Math.max(...lines.map((l) => g.measureText(l).width));
      const bw = tw + 6 * cq;
      const bh = px * 1.25 * 2 + 3 * cq;
      const x = W - 3 * cq - bw;
      const y = H * 0.84 - bh;
      g.fillStyle = p.badge.bg;
      roundRect(g, x, y, bw, bh, 1.5 * cq);
      g.fillStyle = "#fff";
      g.textAlign = "right";
      lines.forEach((l, i) => g.fillText(l, x + bw - 3 * cq, y + 1.5 * cq + px * (i + 1) * 1.15));
    }
    const sub = p.subs.find((s) => t >= s.from && t < s.to);
    if (sub) {
      const px = 4.4 * cq;
      g.font = font(px, 600);
      g.textAlign = "center";
      const lines = wrap(g, sub.text, W - 20 * cq);
      const lh = px * 1.45;
      const top = H * 0.73 - lines.length * lh;
      lines.forEach((l, i) => {
        const tw = g.measureText(l).width;
        g.fillStyle = "rgba(0,0,0,.7)";
        roundRect(g, W / 2 - tw / 2 - 2 * cq, top + i * lh, tw + 4 * cq, lh, cq);
        g.fillStyle = "#fff";
        g.fillText(l, W / 2, top + i * lh + px * 1.1);
      });
    }
  }
}

function drawEnd(g: CanvasRenderingContext2D, e: NonNullable<Plan["end"]>, im: Imgs) {
  g.fillStyle = e.bg;
  g.fillRect(0, 0, W, H);
  g.textAlign = "center";
  const parts: { h: number; draw: (y: number) => void }[] = [];
  const text = (s: string, px: number, color: string, weight = 700) => ({
    h: px * 1.3,
    draw: (y: number) => {
      g.font = `${weight} ${px}px Inter, system-ui, sans-serif`;
      g.fillStyle = color;
      g.fillText(s, W / 2, y + px);
    },
  });
  if (im.endLogo) parts.push({ h: 45 * cq, draw: (y) => contain(g, im.endLogo!, W / 2 - 22.5 * cq, y, 45 * cq, 45 * cq) });
  else parts.push(text(e.name, 5 * cq, "#fff"));
  if (e.tagline) parts.push(text(e.tagline, 4.5 * cq, "#fff", 500));
  if (e.phone) parts.push(text(e.phone, 7 * cq, e.accent));
  if (e.email) parts.push(text(e.email, 3.8 * cq, "rgba(255,255,255,.9)", 400));
  if (e.website) parts.push(text(e.website, 3.8 * cq, "rgba(255,255,255,.9)", 400));
  const gap = 4 * cq;
  let y = (H - (parts.reduce((a, x) => a + x.h, 0) + gap * (parts.length - 1))) / 2;
  for (const x of parts) {
    x.draw(y);
    y += x.h + gap;
  }
}

const MIMES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];

// Plays the plan into a 720×1280 canvas with its sound and records it. Takes as long as the reel.
export async function recordReel(p: Plan, onProgress: (t: number) => void): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error("This browser can't record video");
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  const [hook, logo, endLogo] = await Promise.all([p.hook?.img ? loadImage(p.hook.img) : null, p.logo ? loadImage(p.logo.url).catch(() => null) : null, p.end?.logo ? loadImage(p.end.logo).catch(() => null) : null]);
  const im = { hook, logo, endLogo };

  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  const vids = await Promise.all(
    p.clips.map(
      (k) =>
        new Promise<HTMLVideoElement>((ok, fail) => {
          const v = document.createElement("video");
          v.preload = "auto";
          v.playsInline = true;
          v.src = k.url;
          v.oncanplaythrough = () => ok(v);
          v.onerror = () => fail(new Error(`Couldn't load ${k.url}`));
          v.load();
        }),
    ),
  );
  vids.forEach((v) => ctx.createMediaElementSource(v).connect(dest));
  let music: HTMLAudioElement | null = null;
  let musicGain: GainNode | null = null;
  if (p.music) {
    music = new Audio(p.music.url);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.25;
    ctx.createMediaElementSource(music).connect(musicGain).connect(dest);
  }

  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((ok) => (rec.onstop = () => ok()));

  // First frame in place before recording starts.
  cover(g, vids[0], vids[0].videoWidth || W, vids[0].videoHeight || H);
  drawOverlay(g, p, 0, im);
  await ctx.resume();
  rec.start(250);
  if (music) void music.play();

  let i = 0;
  let endStart = 0;
  await new Promise<void>((done) => {
    const startClip = (n: number) => {
      i = n;
      if (n < vids.length) {
        vids[n].currentTime = 0;
        vids[n].onended = () => startClip(n + 1);
        void vids[n].play();
      } else endStart = performance.now();
    };
    startClip(0);
    const tick = () => {
      let t: number;
      if (i < vids.length) {
        const v = vids[i];
        t = p.clips[i].at + v.currentTime;
        cover(g, v, v.videoWidth || W, v.videoHeight || H);
        drawOverlay(g, p, t, im);
      } else {
        t = p.clipsEnd + (performance.now() - endStart) / 1000;
        if (p.end) drawEnd(g, p.end, im);
      }
      if (music && musicGain) {
        const left = Math.min(p.total, p.music!.seconds) - t;
        musicGain.gain.value = 0.25 * Math.max(0, Math.min(1, left / 2));
      }
      onProgress(Math.min(t, p.total));
      if (t >= p.total) return done();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  rec.stop();
  await stopped;
  music?.pause();
  vids.forEach((v) => v.pause());
  void ctx.close();
  return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext: mime.startsWith("video/mp4") ? "mp4" : "webm" };
}

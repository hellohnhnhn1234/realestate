# Scroll Animation Frames

- 192 frames, `frame_0001.jpg` → `frame_0192.jpg`
- 1280×720 JPG, extracted from the source video at its native 24fps (every frame kept — no skipping — so the scroll scrub stays smooth instead of jumping between frames)

## How to use (canvas-based scroll scrub, à la Apple product pages)

```html
<canvas id="hero-canvas"></canvas>

<script>
const frameCount = 192;
const currentFrame = i => `frames/frame_${(i + 1).toString().padStart(4, '0')}.jpg`;

const canvas = document.getElementById('hero-canvas');
const context = canvas.getContext('2d');
canvas.width = 1280;
canvas.height = 720;

const images = [];
const imageSeq = { frame: 0 };

for (let i = 0; i < frameCount; i++) {
  const img = new Image();
  img.src = currentFrame(i);
  images.push(img);
}

// Draw current frame
function render() {
  const img = images[imageSeq.frame];
  if (img && img.complete) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0);
  }
}
images[0].onload = render;

// Tie frame index to scroll position of a tall wrapper section
function updateFrameOnScroll() {
  const wrapper = document.querySelector('.scroll-wrapper'); // set height e.g. 500vh
  const rect = wrapper.getBoundingClientRect();
  const scrollFraction = Math.min(Math.max(-rect.top / (rect.height - window.innerHeight), 0), 1);
  const frameIndex = Math.min(frameCount - 1, Math.floor(scrollFraction * frameCount));
  if (frameIndex !== imageSeq.frame) {
    imageSeq.frame = frameIndex;
    render();
  }
}

window.addEventListener('scroll', updateFrameOnScroll);
window.addEventListener('resize', () => { render(); });
</script>
```

## Notes for a smoother feel

- Preload every image before enabling scroll (show a loader/spinner until all 192 are loaded) so there's no flicker on fast scrolls.
- Use `requestAnimationFrame` inside the scroll handler (or throttle it) if you see jank on lower-end devices.
- If the final page needs a smaller download, you can drop to every 2nd frame (96 frames) with negligible visible difference and half the payload — happy to regenerate that version if you want it.

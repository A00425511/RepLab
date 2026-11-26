import { useEffect, useRef, useState } from 'react';

// Drop 5 team-training photos into public/images/ with these names
// (or rename the files and update the src values here).
const IMAGES = [
  { src: '/images/training-1.jpg', alt: 'Athletes training together' },
  { src: '/images/training-2.jpg', alt: 'Strength training session' },
  { src: '/images/training-3.jpg', alt: 'Coach working with an athlete' },
  { src: '/images/training-4.jpg', alt: 'Team workout' },
  { src: '/images/training-5.jpg', alt: 'Athletes in the gym' },
];

export default function Carousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const timer = useRef(null);

  // Auto-advance every 5s; pause while the mouse is over the carousel.
  useEffect(() => {
    if (paused) return;
    timer.current = setInterval(() => {
      setIndex((i) => (i + 1) % IMAGES.length);
    }, 5000);
    return () => clearInterval(timer.current);
  }, [paused]);

  function goTo(i) {
    setIndex(((i % IMAGES.length) + IMAGES.length) % IMAGES.length);
  }

  return (
    <section
      aria-label="Training photos"
      className="bg-white dark:bg-neutral-950"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="mx-auto max-w-6xl px-4 pb-16">
        <div className="relative overflow-hidden rounded-2xl">
          <img
            src={IMAGES[index].src}
            alt={IMAGES[index].alt}
            className="h-64 w-full object-cover sm:h-96"
          />
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            aria-label="Previous photo"
            className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-lg text-white hover:bg-black/70"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            aria-label="Next photo"
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-lg text-white hover:bg-black/70"
          >
            ›
          </button>
        </div>

        <div className="mt-4 flex justify-center gap-2">
          {IMAGES.map((img, i) => (
            <button
              key={img.src}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`Go to photo ${i + 1}`}
              className={`h-2.5 w-2.5 rounded-full ${
                i === index
                  ? 'bg-purple-700 dark:bg-purple-400'
                  : 'bg-neutral-300 hover:bg-neutral-400 dark:bg-neutral-700 dark:hover:bg-neutral-600'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

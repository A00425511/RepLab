import { useEffect, useState } from 'react';

// The 5 mockup training photos, with the mockup's captions overlaid.
// Auto-advances every 5s; arrows + dots to move manually.
const SLIDES = [
  {
    src: '/images/training-1.jpg',
    title: 'One program, the whole team',
    subtitle: 'Build it once — assign it to a group or a single athlete.',
  },
  {
    src: '/images/training-2.jpg',
    title: 'Every station, accounted for',
    subtitle: 'Sets, reps and load — logged as the session happens.',
  },
  {
    src: '/images/training-3.jpg',
    title: 'Coaching, not just programming',
    subtitle: 'Cues and exercise detail travel with every workout.',
  },
  {
    src: '/images/training-4.jpg',
    title: 'Built for real weight rooms',
    subtitle: 'Busy floors, mixed levels, one shared plan for the day.',
  },
  {
    src: '/images/training-5.jpg',
    title: 'PRs that stick',
    subtitle: 'Maxes are saved to the athlete’s profile — not a whiteboard that gets erased.',
  },
];

export default function Carousel() {
  const [index, setIndex] = useState(0);
  const total = SLIDES.length;

  useEffect(() => {
    const timer = setInterval(() => setIndex((i) => (i + 1) % total), 5000);
    return () => clearInterval(timer);
  }, [total]);

  const prev = () => setIndex((i) => (i - 1 + total) % total);
  const next = () => setIndex((i) => (i + 1) % total);
  const slide = SLIDES[index];

  return (
    <div className="relative overflow-hidden rounded-2xl bg-purple-100 dark:bg-neutral-800">
      <img
        src={slide.src}
        alt={slide.title}
        className="h-80 w-full object-cover sm:h-96"
      />
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-4 pb-3 pt-10">
        <p className="font-bold text-white">{slide.title}</p>
        <p className="text-sm text-purple-200">{slide.subtitle}</p>
      </div>
      <button
        type="button"
        onClick={prev}
        aria-label="Previous photo"
        className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-white hover:bg-black/70"
      >
        ‹
      </button>
      <button
        type="button"
        onClick={next}
        aria-label="Next photo"
        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/50 px-3 py-2 text-white hover:bg-black/70"
      >
        ›
      </button>
      <div className="absolute bottom-3 right-3 flex gap-1.5">
        {SLIDES.map((s, i) => (
          <button
            key={s.src}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Go to photo ${i + 1}`}
            className={`h-2 w-2 rounded-full ${
              i === index ? 'bg-white' : 'bg-white/50'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

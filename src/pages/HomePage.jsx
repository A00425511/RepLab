import Nav from '../components/Nav';
import Hero from '../components/Hero';
import About from '../components/About';
import Footer from '../components/Footer';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export default function HomePage() {
  const { hash } = useLocation();

    // Scroll to the section in the URL hash (e.g. /#about) when landing
    // here from another page, or when the hash changes on this page.
    useEffect(() => {
      if (hash) {
        const el = document.querySelector(hash);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }
    }, [hash]);

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-white">
      <Nav />
      <main>
        <Hero />
        <About />
      </main>
      <Footer />
    </div>
  );
}

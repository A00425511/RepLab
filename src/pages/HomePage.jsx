import Nav from '../components/Nav';
import Hero from '../components/Hero';
import About from '../components/About';
import Footer from '../components/Footer';

export default function HomePage() {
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

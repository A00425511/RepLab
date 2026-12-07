import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import Nav from '../components/Nav';
import Hero from '../components/Hero';
import About from '../components/About';
import Footer from '../components/Footer';

export default function HomePage() {
  const { hash } = useLocation();
  const { isAuthenticated, isLoading } = useAuth();

  // Scroll to the section in the URL hash (e.g. /#about) when landing
  // here from another page, or when the hash changes on this page.
  useEffect(() => {
    if (hash) {
      const el = document.querySelector(hash);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  }, [hash]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-white">
        <Nav />
        <main className="mx-auto max-w-6xl px-4 py-16">
          <p role="status" className="text-neutral-600 dark:text-neutral-300">
            Checking your session…
          </p>
        </main>
      </div>
    );
  }

  // Logged-in users go straight to their dashboard. /dashboard
  // (DashboardRedirect) sends them to the dashboard for their role.
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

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

import React, { useState, useEffect } from 'react';
import { useClub, PageRoute } from '../context/ClubContext';
import { Home, Trophy, Users, Info, Phone } from 'lucide-react';
import { getPageHref } from '../utils/seo';

export const MobileFixedFooter: React.FC = () => {
  const { t, currentPage, setCurrentPage } = useClub();
  const [teamSectionFocused, setTeamSectionFocused] = useState(false);

  useEffect(() => {
    if (currentPage !== 'about') {
      setTeamSectionFocused(false);
    }
  }, [currentPage]);

  const scrollToSquadRoster = () => {
    setTeamSectionFocused(true);
    setCurrentPage('about');
    window.setTimeout(() => {
      const el = document.getElementById('squad-roster');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  };

  const goToPage = (page: PageRoute) => {
    setTeamSectionFocused(false);
    setCurrentPage(page);
    if (page === 'about') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  if (currentPage === 'admin' || currentPage === 'sales') return null;

  const navButtons = [
    {
      id: 'home',
      label: t.navHome || 'Home',
      href: getPageHref('home'),
      icon: (active: boolean) => (
        <Home
          className="w-5 h-5"
          fill={active ? 'currentColor' : 'none'}
          strokeWidth={active ? 2.2 : 1.9}
        />
      ),
      onClick: () => goToPage('home'),
      isActive: currentPage === 'home',
    },
    {
      id: 'fixtures',
      label: t.navFixturesShort || 'Fixtures',
      href: getPageHref('fixtures'),
      icon: (active: boolean) => (
        <Trophy className="w-5 h-5" strokeWidth={active ? 2.3 : 1.9} />
      ),
      onClick: () => goToPage('fixtures'),
      isActive: currentPage === 'fixtures',
    },
    {
      id: 'team',
      label: t.navTeam || 'Team',
      href: `${getPageHref('about')}#squad-roster`,
      icon: (active: boolean) => (
        <Users className="w-5 h-5" strokeWidth={active ? 2.3 : 1.9} />
      ),
      onClick: scrollToSquadRoster,
      isActive: currentPage === 'about' && teamSectionFocused,
    },
    {
      id: 'about',
      label: t.navAboutShort || 'About',
      href: getPageHref('about'),
      icon: (active: boolean) => (
        <Info className="w-5 h-5" strokeWidth={active ? 2.3 : 1.9} />
      ),
      onClick: () => goToPage('about'),
      isActive: currentPage === 'about' && !teamSectionFocused,
    },
    {
      id: 'contact',
      label: t.navContact || 'Contact',
      href: getPageHref('contact'),
      icon: (active: boolean) => (
        <Phone className="w-5 h-5" strokeWidth={active ? 2.3 : 1.9} />
      ),
      onClick: () => goToPage('contact'),
      isActive: currentPage === 'contact',
    },
  ];

  return (
    <nav
      aria-label="Mobile Fixed Navigation"
      className="fixed bottom-0 left-0 right-0 z-50 grid grid-cols-5 items-center py-2 px-1 sm:hidden shadow-2xl border-t bg-[#08090b]/95 backdrop-blur-md border-neutral-800/90"
      style={{
        backgroundColor: 'rgba(8, 9, 11, 0.96)',
        borderColor: '#262626',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
      }}
    >
      {navButtons.map((btn) => (
        <a
          key={btn.id}
          href={btn.href}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            btn.onClick();
          }}
          aria-current={btn.isActive ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-xl transition-colors ${
            btn.isActive ? 'font-bold' : 'font-medium hover:text-white'
          }`}
          style={{
            color: btn.isActive ? '#ef4444' : '#f5f5f5',
          }}
        >
          <span
            className="flex items-center justify-center"
            style={{ color: btn.isActive ? '#ef4444' : '#ffffff' }}
          >
            {btn.icon(btn.isActive)}
          </span>
          <span
            className="text-xs font-semibold leading-tight tracking-normal mt-1 truncate max-w-[70px]"
            style={{ color: btn.isActive ? '#ef4444' : '#e5e5e5' }}
          >
            {btn.label}
          </span>
        </a>
      ))}
    </nav>
  );
};

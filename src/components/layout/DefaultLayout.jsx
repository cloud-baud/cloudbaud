import React from 'react';
import { Outlet } from 'react-router-dom';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';

const DefaultLayout = () => {
  return (
    <div className="w-full min-h-dvh bg-background text-foreground flex flex-col justify-between overflow-x-hidden">
      <Header />
      <main className="w-full flex-1 flex flex-col min-w-0">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};

export default DefaultLayout;

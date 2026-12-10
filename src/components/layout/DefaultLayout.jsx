import React from 'react';
import { Outlet } from 'react-router-dom';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';

const DefaultLayout = () => {
  return (
    <div className="w-full min-h-screen bg-background text-foreground flex flex-col justify-between">
      <Header />
      <main className="w-full flex-1 flex flex-col justify-center overflow-y-auto">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};

export default DefaultLayout;

import React, { useEffect, useState } from 'react';
import { useParams, Navigate } from 'react-router-dom';
import { d1Api } from '../lib/d1Api';
import Listing from './Listing';

// /tanah/:slug hanya untuk listing tanah dari database.
// Artikel lahan lama dari GitHub sudah dimigrasi jadi listing.
export default function TanahArticle() {
  const { slug } = useParams();
  const [state, setState] = useState('loading');
  useEffect(() => {
    let cancelled = false;
    setState('loading');
    d1Api.getTanahBySlug(slug).then((data) => {
      if (!cancelled) setState(data ? 'found' : 'none');
    });
    return () => { cancelled = true; };
  }, [slug]);
  if (state === 'found') return <Listing slugType="tanah" />;
  if (state === 'loading') return <div className="mx-auto max-w-3xl px-4 py-16 text-center text-ink/50">Memuat...</div>;
  return <Navigate to="/tanah" replace />;
}

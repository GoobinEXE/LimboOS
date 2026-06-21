import React, { useState, useEffect } from 'react';
import { auth, db } from '../lib/firebase';
import { logout } from '../store/profile';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import Dashboard from './components/Dashboard';
import { ToastProvider } from './components/ToastProvider';
import RetroLoading from '../components/player/RetroLoading';

// Lazy-load Material Symbols font (admin-only, ~250KB)
const MATERIAL_SYMBOLS_URL =
  'https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap';
const ADMIN_CODENAME = 'gm.mpg';
const ADMIN_UIDS = (import.meta.env.VITE_ADMIN_UIDS || '').split(',');

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Load Material Symbols font for admin panel
    if (!document.querySelector(`link[href="${MATERIAL_SYMBOLS_URL}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = MATERIAL_SYMBOLS_URL;
      document.head.appendChild(link);
    }

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const userRef = doc(db, 'users', currentUser.uid);
        getDoc(userRef)
          .then((userSnap) => {
            if (!userSnap.exists()) {
              // Only authorized admins can auto-create their own admin doc on first login
              if (ADMIN_UIDS.includes(currentUser.uid)) {
                setDoc(userRef, {
                  uid: currentUser.uid,
                  email: currentUser.email,
                  displayName: ADMIN_CODENAME,
                  role: 'admin',
                  createdAt: serverTimestamp(),
                  lastLogin: serverTimestamp(),
                }).catch((err) => console.warn('[AdminApp] Error creating admin user doc:', err));
                setIsAdmin(true);
              } else {
                setIsAdmin(false);
              }
            } else {
              const data = userSnap.data();
              const hasAdminAccess = data.role === 'admin' || ADMIN_UIDS.includes(currentUser.uid);
              setIsAdmin(hasAdminAccess);

              if (hasAdminAccess) {
                setDoc(userRef, { lastLogin: serverTimestamp() }, { merge: true }).catch((err) =>
                  console.warn('[AdminApp] Error updating admin login timestamp:', err),
                );
              }
            }
          })
          .catch((err) => {
            console.warn('[AdminApp] Error fetching admin user doc:', err);
            setIsAdmin(false);
          })
          .finally(() => {
            setLoading(false);
          });
      } else {
        setIsAdmin(false);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <RetroLoading
        fullScreen
        message="Inicializando_Protocolos..."
        subMessage="Acessando Terminal Administrativo RM-84"
      />
    );
  }

  if (!user || !isAdmin) {
    window.location.href = '/';
    return null;
  }

  return (
    <ToastProvider>
      <Dashboard user={user} onLogout={logout} />
    </ToastProvider>
  );
}

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut, type User as FirebaseUser } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { fetchBootstrapStatus, fetchServerTime } from '../lib/api';
import type { IsolatedDemoStore } from '../lib/demoData';
import type { UserInvite, UserProfile, UserRole } from '../types/models';

export type AccessState = 'loading' | 'signed_out' | 'authorized' | 'denied' | 'deactivated';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  accessState: AccessState;
  authError: string | null;
  isDemoMode: boolean;
  demoStore: IsolatedDemoStore | null;
  setDemoStore: React.Dispatch<React.SetStateAction<IsolatedDemoStore | null>>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  enterDemoMode: (role?: UserRole) => void;
  switchDemoRole: (role: UserRole) => void;
  exitDemoMode: () => void;
  updateOwnPreferences: (prefs: Partial<Pick<UserProfile, 'preferredLanguage' | 'theme' | 'guideDismissed'>>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accessState, setAccessState] = useState<AccessState>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoStore, setDemoStore] = useState<IsolatedDemoStore | null>(null);

  const linkAndLoadProfile = useCallback(async (fbUser: FirebaseUser) => {
    setAuthError(null);
    if (!fbUser.email || !fbUser.emailVerified) {
      setProfile(null);
      setAccessState('denied');
      return;
    }

    const email = fbUser.email.trim().toLowerCase();
    const userRef = doc(db, 'users', fbUser.uid);

    try {
      const existingSnap = await getDoc(userRef);
      if (existingSnap.exists()) {
        const data = existingSnap.data() as UserProfile;
        if (!data.active) {
          setProfile(data);
          setAccessState('deactivated');
          return;
        }
        setProfile(data);
        setAccessState('authorized');
        return;
      }

      // First-time Google sign-in: check Admin allowlist invite OR server bootstrap admin email
      const inviteRef = doc(db, 'invites', email);
      const inviteSnap = await getDoc(inviteRef);
      const clock = await fetchServerTime();

      if (inviteSnap.exists()) {
        const invite = inviteSnap.data() as Omit<UserInvite, 'id'>;
        if (!invite.active) {
          setProfile(null);
          setAccessState('deactivated');
          return;
        }

        const newProfile: UserProfile = {
          uid: fbUser.uid,
          email,
          name: invite.name || fbUser.displayName || email.split('@')[0],
          role: invite.role,
          active: true,
          departmentId: invite.departmentId || '',
          studentCode: invite.studentCode || '',
          preferredLanguage: 'en',
          guideDismissed: false,
          createdAt: clock.iso,
          updatedAt: clock.iso,
        };

        await setDoc(userRef, newProfile);
        if (!invite.linkedUid) {
          await updateDoc(inviteRef, { linkedUid: fbUser.uid, updatedAt: clock.iso });
        }

        // Link any pre-created student enrolment rows to this uid
        if (invite.role === 'student') {
          try {
            const enrolSnap = await getDocs(
              query(collection(db, 'enrolments'), where('studentEmail', '==', email))
            );
            for (const d of enrolSnap.docs) {
              if (!d.data().studentUid) {
                await updateDoc(d.ref, { studentUid: fbUser.uid, updatedAt: clock.iso });
              }
            }
          } catch {
            // Non-fatal if student has no pre-existing enrolments
          }
        }

        setProfile(newProfile);
        setAccessState('authorized');
        return;
      }

      // Check whether server considers this verified email the initial bootstrap Admin
      let isBootstrapAdmin = false;
      try {
        const boot = await fetchBootstrapStatus();
        isBootstrapAdmin = boot.isBootstrapAdmin;
      } catch {
        isBootstrapAdmin = false;
      }

      if (isBootstrapAdmin) {
        const adminProfile: UserProfile = {
          uid: fbUser.uid,
          email,
          name: fbUser.displayName || 'College Administrator',
          role: 'admin',
          active: true,
          departmentId: '',
          preferredLanguage: 'en',
          guideDismissed: false,
          createdAt: clock.iso,
          updatedAt: clock.iso,
        };
        await setDoc(userRef, adminProfile);
        setProfile(adminProfile);
        setAccessState('authorized');
        return;
      }

      // Unknown email -> Access not granted
      setProfile(null);
      setAccessState('denied');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to verify your account access.');
      setProfile(null);
      setAccessState('denied');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (isDemoMode) return;
      if (!fbUser) {
        setProfile(null);
        setAccessState('signed_out');
        return;
      }
      setAccessState('loading');
      void linkAndLoadProfile(fbUser);
    });
    return () => unsub();
  }, [isDemoMode, linkAndLoadProfile]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setIsDemoMode(false);
    setDemoStore(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in was cancelled.';
      setAuthError(message);
    }
  };

  const signOut = async () => {
    setAuthError(null);
    if (isDemoMode) {
      setIsDemoMode(false);
      setDemoStore(null);
      setProfile(null);
      setAccessState(firebaseUser ? 'loading' : 'signed_out');
      if (firebaseUser) {
        await linkAndLoadProfile(firebaseUser);
      }
      return;
    }
    await fbSignOut(auth);
    setProfile(null);
    setAccessState('signed_out');
  };

  const refreshProfile = async () => {
    if (isDemoMode) return;
    if (auth.currentUser) {
      await linkAndLoadProfile(auth.currentUser);
    }
  };

  const enterDemoMode = (role: UserRole = 'lecturer') => {
    setAuthError(null);
    void import('../lib/demoData')
      .then(({ createIsolatedDemoStore, getDemoUserForRole }) => {
        const fresh = createIsolatedDemoStore();
        setDemoStore(fresh);
        setIsDemoMode(true);
        setProfile(getDemoUserForRole(fresh, role));
        setAccessState('authorized');
      })
      .catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Unable to start demo mode.');
      });
  };

  const switchDemoRole = (role: UserRole) => {
    if (!isDemoMode || !demoStore) return;
    const currentStore = demoStore;
    void import('../lib/demoData')
      .then(({ getDemoUserForRole }) => {
        setProfile(getDemoUserForRole(currentStore, role));
      })
      .catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Unable to switch demo role.');
      });
  };

  const exitDemoMode = () => {
    setIsDemoMode(false);
    setDemoStore(null);
    if (auth.currentUser) {
      setAccessState('loading');
      void linkAndLoadProfile(auth.currentUser);
    } else {
      setProfile(null);
      setAccessState('signed_out');
    }
  };

  const updateOwnPreferences = async (
    prefs: Partial<Pick<UserProfile, 'preferredLanguage' | 'theme' | 'guideDismissed'>>
  ) => {
    if (!profile) return;
    if (isDemoMode) {
      setProfile((prev) => (prev ? { ...prev, ...prefs } : prev));
      return;
    }
    const clock = await fetchServerTime();
    await updateDoc(doc(db, 'users', profile.uid), { ...prefs, updatedAt: clock.iso });
    setProfile((prev) => (prev ? { ...prev, ...prefs, updatedAt: clock.iso } : prev));
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        accessState,
        authError,
        isDemoMode,
        demoStore,
        setDemoStore,
        signInWithGoogle,
        signOut,
        refreshProfile,
        enterDemoMode,
        switchDemoRole,
        exitDemoMode,
        updateOwnPreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

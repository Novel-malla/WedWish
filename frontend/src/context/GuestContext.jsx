import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';

const GuestContext = createContext(null);

export const GuestProvider = ({ children }) => {
  const [guest, setGuest] = useState(null);
  const [joinedWeddings, setJoinedWeddings] = useState([]);
  const [loading, setLoading] = useState(true);

  const refreshGuestSession = useCallback(async () => {
    try {
      const data = await apiRequest('/guest/session?optional=1');
      setGuest(data.guest || null);
      setJoinedWeddings(data.joinedWeddings || []);
    } catch {
      setGuest(null);
      setJoinedWeddings([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshGuestSession();
  }, [refreshGuestSession]);

  const leaveGuestSession = async () => {
    try {
      await apiRequest('/guest/logout', { method: 'POST' });
    } finally {
      setGuest(null);
      setJoinedWeddings([]);
    }
  };

  return (
    <GuestContext.Provider
      value={{
        guest,
        joinedWeddings,
        loading,
        isGuestAuthenticated: Boolean(guest),
        refreshGuestSession,
        leaveGuestSession
      }}
    >
      {children}
    </GuestContext.Provider>
  );
};

export const useGuest = () => {
  const ctx = useContext(GuestContext);
  if (!ctx) {
    throw new Error('useGuest must be used inside GuestProvider');
  }
  return ctx;
};

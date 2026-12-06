import { QueryClient } from '@tanstack/react-query';
import axios from 'axios';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => {
        const s = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (s && s >= 400 && s < 500) return false; // never retry auth/validation errors
        return count < 2;
      },
    },
    mutations: { retry: false },
  },
});

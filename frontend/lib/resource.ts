"use client";

import { useEffect, useState } from "react";
import { api, errorMessage } from "./api";

export function useResource<T>(path: string | null, token?: string, revision = 0) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: Boolean(path) });
  useEffect(() => {
    if (!path) {
      setState({ loading: false });
      return;
    }
    const controller = new AbortController();
    setState({ loading: true });
    api<T>(path, { token, signal: controller.signal, cache: "no-store" })
      .then(({ data }) => {
        if (!controller.signal.aborted) setState({ data, loading: false });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ error: errorMessage(error), loading: false });
      });
    return () => controller.abort();
  }, [path, token, revision]);
  return state;
}

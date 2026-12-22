import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { Product, QuoteBasketItem } from "./types";

const STORAGE_KEY = "bentrac-quote-v1";

type QuoteBasketContextValue = {
  items: QuoteBasketItem[];
  count: number;
  hydrated: boolean;
  add: (product: Product, quantity?: number) => void;
  update: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
};

const QuoteBasketContext = createContext<QuoteBasketContextValue | null>(null);

export function QuoteBasketProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<QuoteBasketItem[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setItems(parsed.filter((item): item is QuoteBasketItem => (
            typeof item === "object" && item !== null &&
            typeof item.productId === "string" && typeof item.name === "string" &&
            typeof item.quantity === "number" && item.quantity > 0
          )));
        }
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items, hydrated]);

  const add = useCallback((product: Product, quantity = 1) => {
    setItems((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if (existing) return current.map((item) => item.productId === product.id ? { ...item, quantity: Math.min(10000, item.quantity + quantity) } : item);
      return [...current, {
        productId: product.id,
        slug: product.slug,
        name: product.name,
        category: product.category_name,
        image: product.image,
        quantity: Math.max(1, quantity),
      }];
    });
    toast.success(`${product.name} added to your quotation`);
  }, []);

  const update = useCallback((productId: string, quantity: number) => {
    setItems((current) => current.map((item) => item.productId === productId ? { ...item, quantity: Math.max(1, Math.min(10000, Math.round(quantity))) } : item));
  }, []);

  const remove = useCallback((productId: string) => {
    setItems((current) => current.filter((item) => item.productId !== productId));
  }, []);

  const clear = useCallback(() => setItems([]), []);
  const value = useMemo(() => ({ items, count: items.length, hydrated, add, update, remove, clear }), [items, hydrated, add, update, remove, clear]);
  return <QuoteBasketContext.Provider value={value}>{children}</QuoteBasketContext.Provider>;
}

export function useQuoteBasket() {
  const context = useContext(QuoteBasketContext);
  if (!context) throw new Error("useQuoteBasket must be used within QuoteBasketProvider");
  return context;
}

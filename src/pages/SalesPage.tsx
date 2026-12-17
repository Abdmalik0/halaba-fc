import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  Edit,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { HalabaCrest } from '../components/HalabaCrest';
import { ClubImages } from '../assets/images';
import { getSafeImageUrl } from '../utils/url';
import { ACCEPT_RASTER_IMAGES, validateAndProcessImageFile } from '../utils/fileUpload';
import {
  clearSalesBearerToken,
  getSalesBearerToken,
  salesApiFetchJson,
  SalesSessionAccount,
  setSalesBearerToken,
} from '../utils/salesApi';
import type { SalesPaidOrderNotification, ShopItem, ShopOrder } from '../types';

const ALL_PRODUCT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Standard'];
const POLL_INTERVAL_MS = 15_000;

function formatEtb(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '0 ETB';
  return `${num.toLocaleString(undefined, { maximumFractionDigits: 2 })} ETB`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getLocalizedString(
  val: ShopItem['name'] | ShopItem['description'] | undefined,
  lang: 'en' | 'am' | 'om'
): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  return val[lang] || val.en || val.am || val.om || '';
}

function playNewOrderChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [659.25, 880]; // E5 -> A5 crisp alert tone
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.24);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

export const SalesPage: React.FC = () => {
  const {
    language,
    setCurrentPage,
    shopItems,
    addShopItem,
    updateShopItem,
    deleteShopItem,
  } = useClub();

  // Strictly in-memory session state
  const [salesAccount, setSalesAccount] = useState<SalesSessionAccount | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(() =>
    Boolean(getSalesBearerToken())
  );

  // Login form state
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginCooldownUntil, setLoginCooldownUntil] = useState<number>(0);
  const [cooldownSec, setCooldownSec] = useState<number>(0);
  const failedAttemptCountRef = useRef<number>(0);

  // Dashboard navigation & alerts
  const [activeTab, setActiveTab] = useState<'alerts' | 'orders' | 'products'>('alerts');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(
    () => {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'unsupported';
      }
      return Notification.permission;
    }
  );
  const [liveAlertToast, setLiveAlertToast] = useState<SalesPaidOrderNotification | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  // Data collections
  const [notifications, setNotifications] = useState<SalesPaidOrderNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [products, setProducts] = useState<ShopItem[]>([]);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Filters
  const [alertsUnreadOnly, setAlertsUnreadOnly] = useState<boolean>(false);
  const [orderSearch, setOrderSearch] = useState<string>('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | 'PAID' | 'DELIVERED' | 'PENDING'>('ALL');
  const [productSearch, setProductSearch] = useState<string>('');
  const [productStockFilter, setProductStockFilter] = useState<'ALL' | 'IN_STOCK' | 'OUT_OF_STOCK'>('ALL');

  // Row mutations
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState<boolean>(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [togglingStockId, setTogglingStockId] = useState<string | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [productsUsingFirestoreFallback, setProductsUsingFirestoreFallback] = useState<boolean>(false);

  // Product modal
  const [isProductModalOpen, setIsProductModalOpen] = useState<boolean>(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [formNameEn, setFormNameEn] = useState('');
  const [formNameAm, setFormNameAm] = useState('');
  const [formNameOm, setFormNameOm] = useState('');
  const [formDescEn, setFormDescEn] = useState('');
  const [formDescAm, setFormDescAm] = useState('');
  const [formDescOm, setFormDescOm] = useState('');
  const [formPrice, setFormPrice] = useState<string>('1800');
  const [formCategory, setFormCategory] = useState<'JERSEY' | 'KIT' | 'ACCESSORY'>('JERSEY');
  const [formSizes, setFormSizes] = useState<string[]>(['S', 'M', 'L', 'XL']);
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formInStock, setFormInStock] = useState<boolean>(true);
  const [formFeatured, setFormFeatured] = useState<boolean>(false);
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [isSavingProduct, setIsSavingProduct] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const knownPaidIdsRef = useRef<Set<string>>(new Set());
  const hasInitializedPollRef = useRef<boolean>(false);

  // Countdown timer for login rate-limit cooldown
  useEffect(() => {
    if (!loginCooldownUntil || loginCooldownUntil <= Date.now()) {
      setCooldownSec(0);
      return;
    }
    const tick = () => {
      const rem = loginCooldownUntil - Date.now();
      if (rem <= 0) {
        setCooldownSec(0);
        setLoginCooldownUntil(0);
      } else {
        setCooldownSec(Math.ceil(rem / 1000));
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [loginCooldownUntil]);

  // Verify existing in-memory session token if component remounted within same SPA tab
  useEffect(() => {
    const token = getSalesBearerToken();
    if (!token) {
      setIsCheckingSession(false);
      return;
    }

    let cancelled = false;
    (async () => {
      const res = await salesApiFetchJson<{
        success: boolean;
        authenticated?: boolean;
        account?: SalesSessionAccount;
      }>('/api/sales/auth/me');
      if (cancelled) return;
      if (res.ok && res.data?.authenticated && res.data.account) {
        setSalesAccount(res.data.account);
      } else {
        clearSalesBearerToken();
        setSalesAccount(null);
      }
      setIsCheckingSession(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const showNotice = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setActionFeedback({ message, type });
  }, []);

  const fetchSalesWorkspaceData = useCallback(
    async (options: { background?: boolean } = {}) => {
      if (!getSalesBearerToken()) return;
      if (options.background) {
        setIsRefreshing(true);
      } else {
        setIsLoadingData(true);
      }

      const [notifRes, ordersRes, productsRes] = await Promise.all([
        salesApiFetchJson<{
          success: boolean;
          unreadCount?: number;
          notifications?: SalesPaidOrderNotification[];
        }>('/api/sales/notifications'),
        salesApiFetchJson<{
          success: boolean;
          orders?: ShopOrder[];
        }>('/api/shop-orders'),
        salesApiFetchJson<{
          success: boolean;
          products?: ShopItem[];
        }>('/api/products'),
      ]);

      setIsLoadingData(false);
      setIsRefreshing(false);

      // If session expired/revoked on server, return cleanly to login view
      if (notifRes.status === 401 || ordersRes.status === 401) {
        clearSalesBearerToken();
        setSalesAccount(null);
        setLoginError('Your sales session expired or was revoked. Please sign in again.');
        return;
      }

      if (notifRes.ok && notifRes.data?.success) {
        const nextNotifs = Array.isArray(notifRes.data.notifications)
          ? notifRes.data.notifications
          : [];
        setNotifications(nextNotifs);
        setUnreadCount(
          typeof notifRes.data.unreadCount === 'number'
            ? notifRes.data.unreadCount
            : nextNotifs.filter((n) => !n.isRead).length
        );

        const nextIds = new Set(nextNotifs.map((n) => n.id));
        if (hasInitializedPollRef.current) {
          const newlyPaid = nextNotifs.find(
            (n) => !knownPaidIdsRef.current.has(n.id) && !n.isRead
          );
          if (newlyPaid) {
            setLiveAlertToast(newlyPaid);
            if (soundEnabled) {
              playNewOrderChime();
            }
            if (
              typeof window !== 'undefined' &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              try {
                new Notification(`New Paid Shop Order ${newlyPaid.orderNumber}`, {
                  body: `${newlyPaid.fullName} · ${newlyPaid.itemName} (Size ${newlyPaid.size}) · ${formatEtb(newlyPaid.amount)}`,
                  tag: `halaba-paid-${newlyPaid.id}`,
                });
              } catch {
                // Ignore browser notification exceptions in restricted tabs
              }
            }
          }
        }
        knownPaidIdsRef.current = nextIds;
        hasInitializedPollRef.current = true;
      }

      if (ordersRes.ok && ordersRes.data?.success && Array.isArray(ordersRes.data.orders)) {
        setOrders(ordersRes.data.orders);
      }

      if (productsRes.ok && productsRes.data?.success) {
        const resAny = productsRes.data as { configured?: boolean; products?: ShopItem[] };
        if (resAny.configured === false) {
          setProductsUsingFirestoreFallback(true);
          setProducts(shopItems);
        } else if (Array.isArray(resAny.products)) {
          setProductsUsingFirestoreFallback(false);
          setProducts(resAny.products);
        }
      }

      setLastSyncedAt(new Date().toISOString());
    },
    [soundEnabled]
  );

  useEffect(() => {
    if (!salesAccount) {
      hasInitializedPollRef.current = false;
      knownPaidIdsRef.current = new Set();
      return;
    }

    void fetchSalesWorkspaceData({ background: false });
    const intervalId = window.setInterval(() => {
      void fetchSalesWorkspaceData({ background: true });
    }, POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [salesAccount, fetchSalesWorkspaceData]);

  useEffect(() => {
    if (productsUsingFirestoreFallback) {
      setProducts(shopItems);
    }
  }, [productsUsingFirestoreFallback, shopItems]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSec > 0 || isSigningIn) return;
    const cleanUser = usernameInput.trim();
    if (!cleanUser || !passwordInput) {
      setLoginError('Enter both your sales username/email and password.');
      return;
    }

    setIsSigningIn(true);
    setLoginError(null);

    const res = await salesApiFetchJson<{
      success: boolean;
      token?: string;
      account?: SalesSessionAccount;
      error?: string;
    }>('/api/sales/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: cleanUser,
        password: passwordInput,
      }),
    });

    setIsSigningIn(false);

    if (!res.ok || !res.data?.success || !res.data.token || !res.data.account) {
      failedAttemptCountRef.current += 1;
      if (res.status === 429 || failedAttemptCountRef.current >= 5) {
        const waitMs = res.status === 429 ? 60_000 : 15_000;
        setLoginCooldownUntil(Date.now() + waitMs);
      }
      setLoginError(res.error || 'Invalid sales credentials.');
      return;
    }

    failedAttemptCountRef.current = 0;
    setPasswordInput('');
    setSalesBearerToken(res.data.token);
    setSalesAccount(res.data.account);
  };

  const handleSignOut = async () => {
    await salesApiFetchJson('/api/sales/auth/logout', { method: 'POST' });
    clearSalesBearerToken();
    setSalesAccount(null);
    setNotifications([]);
    setOrders([]);
    setProducts([]);
    setUnreadCount(0);
    setLiveAlertToast(null);
    setActionFeedback(null);
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserPermission(result);
      if (result === 'granted') {
        showNotice('Desktop browser alerts enabled for new paid shop orders.');
      } else if (result === 'denied') {
        showNotice('Desktop notifications are blocked by browser settings. In-app sound alerts remain active.', 'error');
      }
    } catch {
      setBrowserPermission('unsupported');
    }
  };

  const handleAcknowledgeNotification = async (orderId: string) => {
    setAcknowledgingId(orderId);
    const res = await salesApiFetchJson<{ success: boolean }>('/api/sales/notifications/ack', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
    setAcknowledgingId(null);
    if (!res.ok || !res.data?.success) {
      showNotice(res.error || 'Failed to mark alert as read.', 'error');
      return;
    }
    setNotifications((prev) =>
      prev.map((item) =>
        item.id === orderId
          ? { ...item, isRead: true, acknowledgedAt: new Date().toISOString() }
          : item
      )
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    if (liveAlertToast?.id === orderId) {
      setLiveAlertToast(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isMarkingAllRead) return;
    setIsMarkingAllRead(true);
    const res = await salesApiFetchJson<{ success: boolean }>('/api/sales/notifications/ack', {
      method: 'POST',
      body: JSON.stringify({ markAll: true }),
    });
    setIsMarkingAllRead(false);
    if (!res.ok || !res.data?.success) {
      showNotice(res.error || 'Failed to mark all alerts as read.', 'error');
      return;
    }
    const ts = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((item) => ({ ...item, isRead: true, acknowledgedAt: item.acknowledgedAt || ts }))
    );
    setUnreadCount(0);
    setLiveAlertToast(null);
    showNotice('All paid order alerts marked as read.');
  };

  const handleMarkOrderDelivered = async (orderId: string, orderNumber: string) => {
    if (!orderId || updatingOrderId) return;
    setUpdatingOrderId(orderId);
    const res = await salesApiFetchJson<{ success: boolean; order?: ShopOrder }>(
      `/api/shop-orders/${encodeURIComponent(orderId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'DELIVERED' }),
      }
    );
    setUpdatingOrderId(null);

    if (!res.ok || !res.data?.success) {
      showNotice(res.error || 'Failed to update order status.', 'error');
      return;
    }

    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'DELIVERED' } : o))
    );
    setNotifications((prev) =>
      prev.map((n) => (n.id === orderId ? { ...n, orderStatus: 'DELIVERED' } : n))
    );
    showNotice(`Order ${orderNumber} marked as DELIVERED.`);
  };

  const openAddProductModal = () => {
    setEditingProductId(null);
    setFormNameEn('');
    setFormNameAm('');
    setFormNameOm('');
    setFormDescEn('');
    setFormDescAm('');
    setFormDescOm('');
    setFormPrice('1800');
    setFormCategory('JERSEY');
    setFormSizes(['S', 'M', 'L', 'XL']);
    setFormImageUrl(ClubImages.jerseyHomeReal);
    setFormInStock(true);
    setFormFeatured(false);
    setModalError(null);
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (item: ShopItem) => {
    setEditingProductId(item.id);
    setFormNameEn(getLocalizedString(item.name, 'en'));
    setFormNameAm(typeof item.name === 'object' ? item.name.am || '' : '');
    setFormNameOm(typeof item.name === 'object' ? item.name.om || '' : '');
    setFormDescEn(getLocalizedString(item.description, 'en'));
    setFormDescAm(typeof item.description === 'object' ? item.description.am || '' : '');
    setFormDescOm(typeof item.description === 'object' ? item.description.om || '' : '');
    setFormPrice(String(item.price));
    setFormCategory(item.category || 'JERSEY');
    setFormSizes(
      Array.isArray(item.availableSizes) && item.availableSizes.length > 0
        ? item.availableSizes
        : ['S', 'M', 'L', 'XL']
    );
    setFormImageUrl(item.imageUrl || ClubImages.jerseyHomeReal);
    setFormInStock(item.inStock !== false);
    setFormFeatured(Boolean(item.featured));
    setModalError(null);
    setIsProductModalOpen(true);
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingImage(true);
    setModalError(null);
    try {
      const dataUrl = await validateAndProcessImageFile(file);
      setFormImageUrl(dataUrl);
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Could not process image file.');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleToggleProductSize = (size: string) => {
    setFormSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
    );
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const nameEn = formNameEn.trim();
    if (!nameEn) {
      setModalError('Product name (English) is required.');
      return;
    }

    const parsedPrice = Number(formPrice);
    const normalizedPrice = Number.isFinite(parsedPrice)
      ? Math.round(parsedPrice * 100) / 100
      : NaN;
    if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
      setModalError('Product price must be greater than 0 ETB (0 is not allowed).');
      return;
    }

    const safeImage = formImageUrl.trim()
      ? getSafeImageUrl(formImageUrl)
      : ClubImages.jerseyHomeReal;
    if (!safeImage) {
      setModalError('Product image URL must use https://, http://, /..., or an uploaded image.');
      return;
    }

    const payload = {
      name: {
        en: nameEn,
        am: formNameAm.trim() || nameEn,
        om: formNameOm.trim() || nameEn,
      },
      description: {
        en: formDescEn.trim() || nameEn,
        am: formDescAm.trim() || formDescEn.trim() || nameEn,
        om: formDescOm.trim() || formDescEn.trim() || nameEn,
      },
      price: normalizedPrice,
      imageUrl: safeImage,
      availableSizes: formSizes.length > 0 ? formSizes : ['S', 'M', 'L', 'XL'],
      category: formCategory,
      inStock: formInStock,
      featured: formFeatured,
    };

    setIsSavingProduct(true);
    if (productsUsingFirestoreFallback) {
      try {
        if (editingProductId) {
          const existingItem = products.find((p) => p.id === editingProductId);
          await updateShopItem(editingProductId, {
            ...(existingItem || {}),
            ...payload,
          });
        } else {
          await addShopItem(payload);
        }
        setIsSavingProduct(false);
      } catch (err: any) {
        setIsSavingProduct(false);
        setModalError(err?.message || 'Failed to save product.');
        return;
      }
    } else {
      const res = editingProductId
        ? await salesApiFetchJson<{ success: boolean; product?: ShopItem; configured?: boolean }>(
            `/api/products/${encodeURIComponent(editingProductId)}`,
            {
              method: 'PUT',
              body: JSON.stringify(payload),
            }
          )
        : await salesApiFetchJson<{ success: boolean; product?: ShopItem; configured?: boolean }>('/api/products', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
      setIsSavingProduct(false);

      if (!res.ok || !res.data?.success) {
        setModalError(res.error || 'Failed to save product.');
        return;
      }

      if (res.data.product) {
        const saved = res.data.product;
        setProducts((prev) =>
          editingProductId
            ? prev.map((p) => (p.id === saved.id ? saved : p))
            : [saved, ...prev]
        );
      } else {
        void fetchSalesWorkspaceData({ background: true });
      }
    }

    setIsProductModalOpen(false);
    setEditingProductId(null);
    showNotice(
      editingProductId
        ? `Updated "${nameEn}" (${formatEtb(normalizedPrice)}).`
        : `Published "${nameEn}" (${formatEtb(normalizedPrice)}) to club shop.`
    );
  };

  const handleQuickToggleStock = async (item: ShopItem) => {
    if (togglingStockId) return;
    const nextInStock = item.inStock === false;
    setTogglingStockId(item.id);

    if (productsUsingFirestoreFallback) {
      try {
        await updateShopItem(item.id, { inStock: nextInStock });
      } catch (err: any) {
        setTogglingStockId(null);
        showNotice(err?.message || 'Could not update stock status.', 'error');
        return;
      }
      setTogglingStockId(null);
    } else {
      const res = await salesApiFetchJson<{ success: boolean; product?: ShopItem }>(
        `/api/products/${encodeURIComponent(item.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ inStock: nextInStock }),
        }
      );
      setTogglingStockId(null);

      if (!res.ok || !res.data?.success) {
        showNotice(res.error || 'Could not update stock status.', 'error');
        return;
      }
    }

    setProducts((prev) =>
      prev.map((p) => (p.id === item.id ? { ...p, inStock: nextInStock } : p))
    );
    const itemName = getLocalizedString(item.name, 'en');
    showNotice(`"${itemName}" marked as ${nextInStock ? 'In Stock' : 'Out of Stock'}.`);
  };

  const handleDeleteProduct = async (item: ShopItem) => {
    const itemName = getLocalizedString(item.name, 'en');
    setConfirmDeleteProductId(null);
    setDeletingProductId(item.id);

    if (productsUsingFirestoreFallback) {
      try {
        await deleteShopItem(item.id);
      } catch (err: any) {
        setDeletingProductId(null);
        showNotice(err?.message || 'Could not delete product.', 'error');
        return;
      }
      setDeletingProductId(null);
    } else {
      const res = await salesApiFetchJson<{ success: boolean; configured?: boolean }>(
        `/api/products/${encodeURIComponent(item.id)}`,
        { method: 'DELETE' }
      );
      setDeletingProductId(null);

      if (!res.ok || !res.data?.success) {
        showNotice(res.error || 'Could not delete product.', 'error');
        return;
      }
    }

    setProducts((prev) => prev.filter((p) => p.id !== item.id));
    showNotice(`Deleted "${itemName}" from shop catalog.`);
  };

  const filteredNotifications = useMemo(
    () => (alertsUnreadOnly ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, alertsUnreadOnly]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((ord) => {
      if (orderStatusFilter !== 'ALL' && ord.status !== orderStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.tx_ref.toLowerCase().includes(q) ||
        ord.fullName.toLowerCase().includes(q) ||
        ord.phone.toLowerCase().includes(q) ||
        ord.itemName.toLowerCase().includes(q) ||
        ord.city.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((item) => {
      const inStock = item.inStock !== false;
      if (productStockFilter === 'IN_STOCK' && !inStock) return false;
      if (productStockFilter === 'OUT_OF_STOCK' && inStock) return false;
      if (!q) return true;
      const en = getLocalizedString(item.name, 'en').toLowerCase();
      const am = getLocalizedString(item.name, 'am').toLowerCase();
      return en.includes(q) || am.includes(q) || (item.category || '').toLowerCase().includes(q);
    });
  }, [products, productSearch, productStockFilter]);

  const kpis = useMemo(() => {
    const awaitingDelivery = orders.filter((o) => o.status === 'PAID').length;
    const delivered = orders.filter((o) => o.status === 'DELIVERED').length;
    const inStock = products.filter((p) => p.inStock !== false).length;
    return {
      unreadCount,
      awaitingDelivery,
      delivered,
      totalProducts: products.length,
      inStock,
    };
  }, [orders, products, unreadCount]);

  if (isCheckingSession) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="flex items-center gap-3 text-sm text-neutral-300">
          <Loader2 className="w-5 h-5 animate-spin text-red-500" />
          <span>Verifying sales session...</span>
        </div>
      </div>
    );
  }

  // SIGN-IN SCREEN
  if (!salesAccount) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 flex items-center justify-center min-h-[75vh]">
        <div className="w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3 pb-5 border-b border-neutral-800">
            <HalabaCrest size={48} />
            <div>
              <h1 className="font-sports font-black text-2xl text-white uppercase tracking-wide">
                Shop Sales Portal
              </h1>
              <p className="text-xs text-neutral-400">
                HALABA City FC · Merchandise & Paid Order Alerts
              </p>
            </div>
          </div>

          {loginError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-950/70 border border-red-700/70 text-red-200 text-xs flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4 text-sm">
            <div>
              <label
                htmlFor="sales-username"
                className="block text-xs font-medium text-neutral-300 mb-1.5"
              >
                Sales Username or Email
              </label>
              <input
                id="sales-username"
                type="text"
                autoComplete="username"
                required
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="sales@halabacitysc.com"
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-950 border border-neutral-800 text-white text-sm focus:border-red-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="sales-password"
                className="block text-xs font-medium text-neutral-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="sales-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter your sales password"
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-neutral-950 border border-neutral-800 text-white text-sm focus:border-red-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSigningIn || cooldownSec > 0}
              className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isSigningIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : cooldownSec > 0 ? (
                <>
                  <Lock className="w-4 h-4" />
                  <span className="tabular-nums">Retry in {cooldownSec}s</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Sign In to Sales Portal</span>
                </>
              )}
            </button>
          </form>

          <div className="pt-4 border-t border-neutral-800 flex items-center justify-between gap-3 text-xs text-neutral-400">
            <span>Access scoped strictly to Shop & Paid Orders.</span>
            <button
              type="button"
              onClick={() => setCurrentPage('shop')}
              className="text-neutral-200 hover:text-white underline whitespace-nowrap shrink-0"
            >
              Back to Shop
            </button>
          </div>
        </div>
      </div>
    );
  }

  // AUTHENTICATED SALES DASHBOARD
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Bar */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <HalabaCrest size={44} />
          <div className="min-w-0">
            <h1 className="font-sports font-black text-2xl text-white uppercase tracking-wide truncate">
              Club Shop Sales Desk
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
              <span className="text-neutral-200 font-medium">{salesAccount.displayName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{salesAccount.username}</span>
              <span aria-hidden="true">·</span>
              <span>Shop Catalog & Paid Orders Only</span>
              {lastSyncedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Synced {formatDateTime(lastSyncedAt)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              soundEnabled
                ? 'bg-neutral-800 border-neutral-700 text-neutral-100 hover:bg-neutral-700'
                : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-neutral-200'
            }`}
            title={soundEnabled ? 'Mute sound chimes' : 'Enable sound chimes for new paid orders'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          {browserPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                browserPermission === 'granted'
                  ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                  : 'bg-neutral-800 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
              }`}
            >
              {browserPermission === 'granted' ? (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  <span>Desktop Alerts On</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5 text-amber-400" />
                  <span>Enable Desktop Alerts</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void fetchSalesWorkspaceData({ background: true })}
            className="px-3 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-100 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="px-3.5 py-2 rounded-lg bg-red-950/70 hover:bg-red-900 border border-red-800/70 text-red-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Live Incoming Paid Order Alert Banner */}
      {liveAlertToast && (
        <div
          role="status"
          className="p-4 rounded-xl bg-emerald-950/80 border border-emerald-600/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <Bell className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <p className="font-semibold text-white text-sm">
                New Paid Shop Order Received: <span className="font-mono text-emerald-300">{liveAlertToast.orderNumber}</span>
              </p>
              <p className="text-emerald-100/90 tabular-nums">
                {liveAlertToast.fullName} ({liveAlertToast.phone}) · {liveAlertToast.itemName} (Size {liveAlertToast.size}, Qty {liveAlertToast.quantity}) ·{' '}
                <strong className="text-white">{formatEtb(liveAlertToast.amount)}</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('alerts');
                setLiveAlertToast(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              View Order
            </button>
            <button
              type="button"
              onClick={() => void handleAcknowledgeNotification(liveAlertToast.id)}
              className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              Mark Read
            </button>
          </div>
        </div>
      )}

      {/* Action Feedback Banner */}
      {actionFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
              : 'bg-red-950/60 border-red-700/60 text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-neutral-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800">
          <div className="text-xs text-neutral-400">Unread Paid Alerts</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                kpis.unreadCount > 0 ? 'text-amber-400' : 'text-white'
              }`}
            >
              {kpis.unreadCount}
            </span>
            <span className="text-xs text-neutral-400">
              {kpis.unreadCount > 0 ? 'Action Needed' : 'All Caught Up'}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800">
          <div className="text-xs text-neutral-400">Awaiting Delivery</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
              {kpis.awaitingDelivery}
            </span>
            <span className="text-xs text-neutral-400">Verified PAID</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800">
          <div className="text-xs text-neutral-400">Delivered Orders</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold text-blue-400 tabular-nums">
              {kpis.delivered}
            </span>
            <span className="text-xs text-neutral-400">Fulfilled</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800">
          <div className="text-xs text-neutral-400">Shop Catalog</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold text-white tabular-nums">
              {kpis.totalProducts}
            </span>
            <span className="text-xs text-neutral-400 tabular-nums">
              {kpis.inStock} in stock
            </span>
          </div>
        </div>
      </div>

      {/* Main Workspace Panel */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
        {/* Workspace Tabs & Primary Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-neutral-800">
          <div className="flex flex-wrap items-center gap-1.5 bg-neutral-950 p-1 rounded-xl border border-neutral-800">
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'alerts'
                  ? 'bg-neutral-800 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Paid Order Alerts</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  unreadCount > 0 ? 'text-amber-400 font-bold' : 'text-neutral-400'
                }`}
              >
                ({unreadCount})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-neutral-800 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Customer Orders</span>
              <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                ({orders.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'products'
                  ? 'bg-neutral-800 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Shop Products</span>
              <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                ({products.length})
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={openAddProductModal}
            className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product</span>
          </button>
        </div>

        {/* Loading Skeleton */}
        {isLoadingData ? (
          <div className="space-y-3 py-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-16 rounded-xl bg-neutral-950 border border-neutral-800/80 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <>
            {/* TAB 1: PAID ORDER ALERTS */}
            {activeTab === 'alerts' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAlertsUnreadOnly(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !alertsUnreadOnly
                          ? 'bg-neutral-800 border-neutral-700 text-white'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      All Paid Orders ({notifications.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAlertsUnreadOnly(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        alertsUnreadOnly
                          ? 'bg-neutral-800 border-neutral-700 text-white'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                      }`}
                    >
                      Unread Only ({unreadCount})
                    </button>
                  </div>

                  {unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={isMarkingAllRead}
                      onClick={() => void handleMarkAllRead()}
                      className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-100 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 self-start sm:self-auto"
                    >
                      <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isMarkingAllRead ? 'Marking...' : 'Mark All Read'}</span>
                    </button>
                  )}
                </div>

                {filteredNotifications.length === 0 ? (
                  <div className="py-12 px-6 rounded-xl bg-neutral-950 border border-neutral-800 text-center space-y-2">
                    <ShoppingCart className="w-9 h-9 text-neutral-600 mx-auto" />
                    <h2 className="font-semibold text-base text-white">
                      {alertsUnreadOnly ? 'No Unread Paid Order Alerts' : 'No Paid Shop Orders Yet'}
                    </h2>
                    <p className="text-xs text-neutral-400 max-w-md mx-auto">
                      Whenever a supporter completes a Chapa purchase in the club shop, a verified order alert appears here automatically.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-800 border border-neutral-800 rounded-xl bg-neutral-950 overflow-hidden">
                    {filteredNotifications.map((alert) => (
                      <div
                        key={alert.id}
                        className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                          !alert.isRead ? 'bg-neutral-900/70' : 'hover:bg-neutral-900/40'
                        }`}
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-amber-400">
                              {alert.orderNumber}
                            </span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span className="font-semibold text-white">{alert.fullName}</span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span className="font-mono text-neutral-300 tabular-nums">
                              {alert.phone}
                            </span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span
                              className={
                                !alert.isRead
                                  ? 'text-amber-400 font-semibold'
                                  : 'text-neutral-400'
                              }
                            >
                              {!alert.isRead ? 'Unread Alert' : 'Acknowledged'}
                            </span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span
                              className={
                                alert.orderStatus === 'DELIVERED'
                                  ? 'text-blue-400 font-medium'
                                  : 'text-emerald-400 font-medium'
                              }
                            >
                              {alert.orderStatus === 'DELIVERED' ? 'Delivered' : 'Ready for Delivery'}
                            </span>
                          </div>

                          <div className="text-sm text-neutral-200 flex flex-wrap items-center gap-2">
                            <span className="font-medium text-white">{alert.itemName}</span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span className="text-xs text-neutral-300">
                              Size {alert.size} · Qty <span className="tabular-nums">{alert.quantity}</span>
                            </span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span className="font-mono font-bold text-emerald-400 tabular-nums">
                              {formatEtb(alert.amount)}
                            </span>
                          </div>

                          <div className="text-xs text-neutral-400 flex flex-wrap items-center gap-2">
                            <span>
                              Deliver to: {alert.streetAddress ? `${alert.streetAddress}, ` : ''}
                              {alert.city}
                            </span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span className="tabular-nums">Paid {formatDateTime(alert.paidAt)}</span>
                            <span aria-hidden="true" className="text-neutral-600">·</span>
                            <span className="font-mono text-neutral-500">{alert.tx_ref}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {!alert.isRead && (
                            <button
                              type="button"
                              disabled={acknowledgingId === alert.id}
                              onClick={() => void handleAcknowledgeNotification(alert.id)}
                              className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-100 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span>{acknowledgingId === alert.id ? 'Saving...' : 'Mark Read'}</span>
                            </button>
                          )}

                          {alert.orderStatus === 'PAID' && (
                            <button
                              type="button"
                              disabled={updatingOrderId === alert.id}
                              onClick={() => void handleMarkOrderDelivered(alert.id, alert.orderNumber)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>
                                {updatingOrderId === alert.id ? 'Saving...' : 'Mark Delivered'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: CUSTOMER ORDERS TABLE */}
            {activeTab === 'orders' && (
              <div className="space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search by order #, customer, phone, or item..."
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white text-xs focus:border-red-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['ALL', 'PAID', 'DELIVERED', 'PENDING'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setOrderStatusFilter(status)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          orderStatusFilter === status
                            ? 'bg-neutral-800 border-neutral-700 text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                        }`}
                      >
                        {status === 'ALL' ? 'All Orders' : status}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="py-12 px-6 rounded-xl bg-neutral-950 border border-neutral-800 text-center space-y-2">
                    <Package className="w-9 h-9 text-neutral-600 mx-auto" />
                    <h2 className="font-semibold text-base text-white">No Matching Shop Orders</h2>
                    <p className="text-xs text-neutral-400">
                      Adjust your filter or search query to view customer orders.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-neutral-800 rounded-xl bg-neutral-950">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead>
                        <tr className="border-b border-neutral-800 text-neutral-400">
                          <th className="py-3 px-3.5 font-medium">Order Ref</th>
                          <th className="py-3 px-3.5 font-medium">Customer</th>
                          <th className="py-3 px-3.5 font-medium">Phone</th>
                          <th className="py-3 px-3.5 font-medium">Item / Size / Qty</th>
                          <th className="py-3 px-3.5 font-medium">Delivery Address</th>
                          <th className="py-3 px-3.5 font-medium text-right">Amount</th>
                          <th className="py-3 px-3.5 font-medium">Status</th>
                          <th className="py-3 px-3.5 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-800/70">
                        {filteredOrders.map((ord) => (
                          <tr key={ord.id} className="hover:bg-neutral-900/60">
                            <td className="py-3 px-3.5 font-mono">
                              <div className="font-semibold text-amber-400">{ord.orderNumber}</div>
                              <div className="text-[11px] text-neutral-500">{ord.tx_ref}</div>
                            </td>
                            <td className="py-3 px-3.5 font-medium text-white">{ord.fullName}</td>
                            <td className="py-3 px-3.5 font-mono text-neutral-300 tabular-nums">
                              {ord.phone}
                            </td>
                            <td className="py-3 px-3.5 text-neutral-200">
                              <span className="font-medium text-white">{ord.itemName}</span>
                              <span className="text-neutral-500"> · Size {ord.size} · Qty </span>
                              <span className="font-mono tabular-nums">{ord.quantity || 1}</span>
                            </td>
                            <td className="py-3 px-3.5 text-neutral-300 max-w-xs truncate">
                              {ord.streetAddress ? `${ord.streetAddress}, ` : ''}
                              {ord.city}
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono font-bold text-emerald-400 tabular-nums">
                              {formatEtb(ord.amount)}
                            </td>
                            <td className="py-3 px-3.5">
                              <span
                                className={`font-semibold ${
                                  ord.status === 'DELIVERED'
                                    ? 'text-blue-400'
                                    : ord.status === 'PAID'
                                    ? 'text-emerald-400'
                                    : ord.status === 'FAILED' || ord.status === 'CANCELLED'
                                    ? 'text-red-400'
                                    : 'text-amber-400'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </td>
                            <td className="py-3 px-3.5 text-right">
                              {ord.status === 'PAID' ? (
                                <button
                                  type="button"
                                  disabled={updatingOrderId === ord.id}
                                  onClick={() => void handleMarkOrderDelivered(ord.id, ord.orderNumber)}
                                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                                >
                                  {updatingOrderId === ord.id ? 'Saving...' : 'Mark Delivered'}
                                </button>
                              ) : ord.status === 'DELIVERED' ? (
                                <span className="text-neutral-400">Delivered</span>
                              ) : (
                                <span className="text-neutral-500">Awaiting Payment</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: SHOP PRODUCTS CATALOG */}
            {activeTab === 'products' && (
              <div className="space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Search jerseys, kits, or accessories..."
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white text-xs focus:border-red-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'ALL', label: 'All Products' },
                        { id: 'IN_STOCK', label: 'In Stock' },
                        { id: 'OUT_OF_STOCK', label: 'Out of Stock' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setProductStockFilter(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          productStockFilter === opt.id
                            ? 'bg-neutral-800 border-neutral-700 text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredProducts.length === 0 ? (
                  <div className="py-12 px-6 rounded-xl bg-neutral-950 border border-neutral-800 text-center space-y-3">
                    <ShoppingBag className="w-9 h-9 text-neutral-600 mx-auto" />
                    <h2 className="font-semibold text-base text-white">No Shop Products Found</h2>
                    <p className="text-xs text-neutral-400">
                      Add a jersey, training kit, or supporter accessory to publish it to the store.
                    </p>
                    <button
                      type="button"
                      onClick={openAddProductModal}
                      className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add First Product</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredProducts.map((item) => {
                      const title = getLocalizedString(item.name, language === 'am' ? 'am' : 'en');
                      const desc = getLocalizedString(item.description, 'en');
                      const inStock = item.inStock !== false;
                      const imgSrc = getSafeImageUrl(item.imageUrl) || ClubImages.jerseyHomeReal;

                      return (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex flex-col justify-between gap-4"
                        >
                          <div className="flex gap-3.5">
                            <img
                              src={imgSrc}
                              alt={title}
                              referrerPolicy="no-referrer"
                              className="w-20 h-20 object-cover rounded-lg bg-neutral-900 border border-neutral-800 shrink-0"
                              onError={(e) => {
                                const el = e.currentTarget;
                                if (el.src !== ClubImages.jerseyHomeReal) {
                                  el.src = ClubImages.jerseyHomeReal;
                                }
                              }}
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 text-xs text-neutral-400">
                                <span className="font-medium text-amber-400">
                                  {item.category || 'JERSEY'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className={inStock ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                                  {inStock ? 'In Stock' : 'Out of Stock'}
                                </span>
                              </div>
                              <h3 className="font-semibold text-sm text-white truncate">{title}</h3>
                              <div className="font-mono font-bold text-base text-emerald-400 tabular-nums">
                                {formatEtb(item.price)}
                              </div>
                            </div>
                          </div>

                          <p className="text-xs text-neutral-400 line-clamp-2">{desc}</p>

                          <div className="pt-3 border-t border-neutral-800/80 flex items-center justify-between gap-2 text-xs">
                            <span className="text-neutral-400 font-mono truncate">
                              {(item.availableSizes || []).join(', ')}
                            </span>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={togglingStockId === item.id}
                                onClick={() => void handleQuickToggleStock(item)}
                                className="px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                {inStock ? 'Set Out' : 'Set In Stock'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditProductModal(item)}
                                className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors cursor-pointer"
                                title="Edit Product"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteProductId === item.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={deletingProductId === item.id}
                                    onClick={() => void handleDeleteProduct(item)}
                                    className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    {deletingProductId === item.id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      'Confirm'
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={deletingProductId === item.id}
                                    onClick={() => setConfirmDeleteProductId(null)}
                                    className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[11px] font-semibold transition-colors cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={deletingProductId === item.id}
                                  onClick={() => setConfirmDeleteProductId(item.id)}
                                  className="p-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/80 text-red-400 border border-red-800/60 transition-colors cursor-pointer disabled:opacity-50"
                                  title="Delete Product"
                                >
                                  {deletingProductId === item.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* ADD / EDIT PRODUCT MODAL */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-neutral-900 border border-neutral-800 rounded-2xl p-6 space-y-5 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-800">
              <h2 className="font-sports font-bold text-xl text-white uppercase tracking-wide">
                {editingProductId ? 'Edit Shop Product' : 'Add Shop Product'}
              </h2>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300"
                aria-label="Close product modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-red-950/70 border border-red-700/70 text-red-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Name (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formNameEn}
                    onChange={(e) => setFormNameEn(e.target.value)}
                    placeholder="Official 2026 Home Jersey"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Name (Amharic)
                  </label>
                  <input
                    type="text"
                    value={formNameAm}
                    onChange={(e) => setFormNameAm(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Name (Afan Oromo)
                  </label>
                  <input
                    type="text"
                    value={formNameOm}
                    onChange={(e) => setFormNameOm(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Price (ETB — Any positive amount except 0) *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    required
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    placeholder="e.g. 1800 or 125.50"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white font-mono focus:border-red-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) =>
                      setFormCategory(e.target.value as 'JERSEY' | 'KIT' | 'ACCESSORY')
                    }
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                  >
                    <option value="JERSEY">Jersey</option>
                    <option value="KIT">Kit</option>
                    <option value="ACCESSORY">Accessory</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-medium mb-1">
                  Description (English)
                </label>
                <textarea
                  rows={2}
                  value={formDescEn}
                  onChange={(e) => setFormDescEn(e.target.value)}
                  placeholder="Official club merchandise details..."
                  className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Description (Amharic)
                  </label>
                  <input
                    type="text"
                    value={formDescAm}
                    onChange={(e) => setFormDescAm(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-medium mb-1">
                    Description (Afan Oromo)
                  </label>
                  <input
                    type="text"
                    value={formDescOm}
                    onChange={(e) => setFormDescOm(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-medium mb-1.5">
                  Available Sizes
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALL_PRODUCT_SIZES.map((sz) => {
                    const active = formSizes.includes(sz);
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleToggleProductSize(sz)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-red-600 border-red-500 text-white'
                            : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-medium mb-1">
                  Product Image (URL or Upload)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={formImageUrl}
                    onChange={(e) => setFormImageUrl(e.target.value)}
                    placeholder="/images/halaba_home_jersey_2026.webp or https://..."
                    className="flex-1 px-3 py-2 rounded-lg bg-neutral-950 border border-neutral-800 text-white focus:border-red-500 focus:outline-none"
                  />
                  <label className="px-3.5 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-100 font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0">
                    {isUploadingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{isUploadingImage ? 'Processing...' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept={ACCEPT_RASTER_IMAGES}
                      onChange={handleImageFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-neutral-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formInStock}
                    onChange={(e) => setFormInStock(e.target.checked)}
                    className="rounded border-neutral-700 bg-neutral-950 text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>In Stock (Available for Purchase)</span>
                </label>

                <label className="inline-flex items-center gap-2 text-neutral-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formFeatured}
                    onChange={(e) => setFormFeatured(e.target.checked)}
                    className="rounded border-neutral-700 bg-neutral-950 text-amber-500 focus:ring-amber-500"
                  />
                  <span>Featured Product</span>
                </label>
              </div>

              <div className="pt-4 border-t border-neutral-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSavingProduct ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{editingProductId ? 'Save Changes' : 'Publish Product'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

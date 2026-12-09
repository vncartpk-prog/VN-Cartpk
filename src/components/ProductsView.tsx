import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Edit3,
  Eye,
  History,
  LayoutGrid,
  List,
  Package,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AppSettings, Product, StockMovement } from '../types';
import { api, formatDateTime, formatMoney } from '../lib/bridge';
import { analyzeProductImageOffline, type OfflineAnalysisResult } from '../lib/offlineVision';
import { ImageEditorModal } from './ImageEditorModal';
import { VoiceInputButton } from './VoiceInputButton';

interface ProductsViewProps {
  settings: AppSettings;
  openAddSignal?: boolean;
  focusSearchSignal?: boolean;
  initialSearch?: string;
  onChanged: () => void;
}

const CATEGORIES = [
  'All',
  'Smartphones',
  'Audio & Earbuds',
  'Chargers & Cables',
  'Wearables',
  'Cases & Protectors',
  'Spare Parts',
  'General',
];

export const ProductsView: React.FC<ProductsViewProps> = ({
  settings,
  openAddSignal,
  focusSearchSignal,
  initialSearch = '',
  onChanged,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [category, setCategory] = useState('All');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [showImageEditor, setShowImageEditor] = useState(false);
  const [previewOriginal, setPreviewOriginal] = useState<string | null>(null);
  const [offlineHint, setOfflineHint] = useState<OfflineAnalysisResult | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<{
    suggestedName?: string;
    suggestedCategory?: string;
    suggestedBrand?: string;
    suggestedModel?: string;
    detectedColor?: string;
    characteristics?: string;
    confidenceNote?: string;
  } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotice, setAiNotice] = useState('');

  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [stockDelta, setStockDelta] = useState('1');
  const [stockReason, setStockReason] = useState('Purchase / Restock');
  const [stockNotes, setStockNotes] = useState('');

  const [movementsOpen, setMovementsOpen] = useState(false);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  const searchRef = useRef<HTMLInputElement | null>(null);

  const loadProducts = async () => {
    setLoading(true);
    try {
      const list = await api.listProducts(search, category);
      setProducts(list);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, [search, category]);

  useEffect(() => {
    if (openAddSignal) openNewProduct();
  }, [openAddSignal]);

  useEffect(() => {
    if (focusSearchSignal) searchRef.current?.focus();
  }, [focusSearchSignal]);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const openNewProduct = () => {
    setEditing({
      name: '',
      barcode: '',
      brand: '',
      model: '',
      category: 'Smartphones',
      color: '',
      description: '',
      images: [],
      purchase_price: 0,
      selling_price: 0,
      stock_qty: 0,
      min_stock_alert: settings.lowStockThreshold || 5,
      supplier_info: '',
      notes: '',
    });
    setOfflineHint(null);
    setAiSuggestion(null);
    setAiNotice('');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      if (editing.id) {
        await api.updateProduct(editing.id, editing);
      } else {
        await api.createProduct(editing);
      }
      setEditing(null);
      await loadProducts();
      onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save product');
    }
  };

  const handleAddImageDataUrl = async (dataUrl: string) => {
    setShowImageEditor(false);
    try {
      const uploaded = await api.uploadMedia(dataUrl, 'products', 'product.jpg');
      setEditing((prev) =>
        prev ? { ...prev, images: [...(prev.images || []), uploaded.url] } : prev
      );
      const analysis = await analyzeProductImageOffline(dataUrl, products);
      setOfflineHint(analysis);
      setEditing((prev) =>
        prev && !prev.color ? { ...prev, color: analysis.detectedColor } : prev
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save picture locally');
    }
  };

  const handleBatchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      if (dataUrl) await handleAddImageDataUrl(dataUrl);
    }
  };

  const runOfflineColorDetect = async () => {
    const firstImg = editing?.images?.[0];
    if (!firstImg) return;
    const analysis = await analyzeProductImageOffline(firstImg, products);
    setOfflineHint(analysis);
    if (analysis.detectedColor) {
      setEditing((prev) => (prev ? { ...prev, color: analysis.detectedColor } : prev));
    }
  };

  const runOnlineAiRecognize = async () => {
    const firstImg = editing?.images?.[0];
    if (!firstImg) {
      setAiNotice('Please attach or capture a product photo first.');
      return;
    }
    setAiBusy(true);
    setAiNotice('');
    try {
      // Convert local /media/... URL to data URL if needed
      let dataUrl = firstImg;
      if (!dataUrl.startsWith('data:image/')) {
        const resp = await fetch(firstImg);
        const blob = await resp.blob();
        dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onloadend = () => resolve(String(r.result || ''));
          r.readAsDataURL(blob);
        });
      }
      const res = await api.recognizeProductOnline(dataUrl);
      setAiSuggestion(res);
    } catch (err) {
      setAiNotice(err instanceof Error ? err.message : 'Online AI recognition unavailable offline.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalProduct) return;
    try {
      await api.adjustStock(stockModalProduct.id, Number(stockDelta), stockReason, stockNotes);
      setStockModalProduct(null);
      setStockNotes('');
      await loadProducts();
      onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stock adjustment failed');
    }
  };

  const openStockMovements = async (productId?: number) => {
    const rows = await api.listStockMovements(productId);
    setMovements(rows);
    setMovementsOpen(true);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 min-w-[260px] max-w-xl items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, PRD code, barcode, brand, model, or color..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <VoiceInputButton fieldLabel="Product Search" defaultLang={settings.language} onConfirm={(v) => setSearch(v)} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openStockMovements()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <History className="w-4 h-4" />
            Stock History
          </button>
          <div className="flex items-center p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-500'}`}
              title="Grid View"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded ${viewMode === 'table' ? 'bg-white dark:bg-slate-700 shadow-sm' : 'text-slate-500'}`}
              title="Table View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              category === cat
                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-sm text-rose-700 dark:text-rose-200 flex justify-between items-center">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Product Grid or Table */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-72 rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <Package className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="font-semibold text-slate-900 dark:text-white">No matching products found</h3>
          <p className="text-sm text-slate-500">Add a new product or adjust your search filter.</p>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add First Product
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {products.map((p) => {
            const lowStock = p.stock_qty <= p.min_stock_alert;
            return (
              <div
                key={p.id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-slate-100 dark:bg-slate-800 overflow-hidden group">
                  {p.images[0] ? (
                    <img
                      src={p.images[0]}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                      <Package className="w-8 h-8" />
                      <span className="text-xs">No Photo</span>
                    </div>
                  )}
                  {p.images[0] && (
                    <button
                      type="button"
                      onClick={() => setPreviewOriginal(p.images[0])}
                      title="Open original picture"
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {p.product_code} · {p.category}
                    </div>
                    <h4 className="font-semibold text-slate-900 dark:text-white mt-0.5 line-clamp-1">{p.name}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {[p.brand, p.model, p.color].filter(Boolean).join(' · ') || 'Standard Item'}
                    </p>
                  </div>

                  <div className="flex items-baseline justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                        {formatMoney(p.selling_price, settings.currencySymbol)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        Cost: {formatMoney(p.purchase_price, settings.currencySymbol)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`text-sm font-bold font-mono tabular-nums ${lowStock ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {p.stock_qty} in stock
                      </div>
                      {lowStock && <div className="text-[11px] text-rose-500 font-medium">Low stock</div>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStockModalProduct(p);
                        setStockDelta('5');
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(p);
                        setOfflineHint(null);
                        setAiSuggestion(null);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteProduct(p.id);
                        loadProducts();
                        onChanged();
                      }}
                      title="Archive Product"
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category / Color</th>
                <th className="px-4 py-3 text-right">Purchase</th>
                <th className="px-4 py-3 text-right">Selling</th>
                <th className="px-4 py-3 text-right">Stock</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 font-mono text-xs text-blue-600">{p.product_code}</td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900 dark:text-white">{p.name}</div>
                    <div className="text-xs text-slate-500">{[p.brand, p.model].filter(Boolean).join(' ')}</div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                    {p.category} {p.color ? `· ${p.color}` : ''}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {formatMoney(p.purchase_price, settings.currencySymbol)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                    {formatMoney(p.selling_price, settings.currencySymbol)}
                  </td>
                  <td className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold ${p.stock_qty <= p.min_stock_alert ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {p.stock_qty}
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setStockModalProduct(p)}
                      className="text-xs font-semibold text-emerald-600 hover:underline"
                    >
                      Adjust Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit Product Modal */}
      {editing && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProduct}
            className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                  {editing.id ? `Edit Product · ${editing.product_code}` : 'Add New Product'}
                </h3>
                <p className="text-xs text-slate-500">
                  Unique product code ({settings.productPrefix}-00000X) is generated automatically on save.
                </p>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 max-h-[75vh] overflow-y-auto space-y-5">
              {/* Images & AI Recognition Section */}
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Product Pictures & AI Recognition
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowImageEditor(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Webcam / Crop Photo
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer hover:bg-slate-100">
                      Import Multiple
                      <input type="file" accept="image/*" multiple onChange={handleBatchUpload} className="hidden" />
                    </label>
                    <button
                      type="button"
                      onClick={runOfflineColorDetect}
                      disabled={!editing.images?.length}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40"
                    >
                      Detect Color (Offline)
                    </button>
                    <button
                      type="button"
                      onClick={runOnlineAiRecognize}
                      disabled={aiBusy || !editing.images?.length}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-40"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {aiBusy ? 'Analyzing...' : 'AI Identify (Online)'}
                    </button>
                  </div>
                </div>

                {(editing.images || []).length > 0 && (
                  <div className="flex flex-wrap gap-2.5">
                    {(editing.images || []).map((imgUrl, idx) => (
                      <div key={idx} className="relative w-24 h-24 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 group">
                        <img src={imgUrl} alt="Product" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1.5 transition-opacity">
                          <button type="button" onClick={() => setPreviewOriginal(imgUrl)} className="p-1 bg-white/90 text-slate-900 rounded">
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditing((prev) =>
                                prev ? { ...prev, images: (prev.images || []).filter((_, i) => i !== idx) } : prev
                              )
                            }
                            className="p-1 bg-rose-600 text-white rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {offlineHint && (
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                      <span className="w-3.5 h-3.5 rounded-full border border-slate-300" style={{ backgroundColor: offlineHint.hexColor }} />
                      Offline Visual Analysis: Detected Color "{offlineHint.detectedColor}" · {offlineHint.aspectHint}
                    </div>
                    {offlineHint.similarProducts.length > 0 && !editing.id && (
                      <div className="text-amber-700 dark:text-amber-300">
                        Similar existing products in inventory:{' '}
                        {offlineHint.similarProducts.map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() => setEditing(sp)}
                            className="underline font-semibold mr-2"
                          >
                            {sp.name} ({sp.product_code})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {aiNotice && <p className="text-xs text-amber-600 dark:text-amber-400">{aiNotice}</p>}

                {aiSuggestion && (
                  <div className="rounded-lg bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-violet-800 dark:text-violet-200">
                        AI Suggestion (Verify Before Saving)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  name: prev.name || aiSuggestion.suggestedName || '',
                                  category: aiSuggestion.suggestedCategory || prev.category,
                                  brand:
                                    aiSuggestion.suggestedBrand && aiSuggestion.suggestedBrand !== 'Unknown'
                                      ? aiSuggestion.suggestedBrand
                                      : prev.brand,
                                  model:
                                    aiSuggestion.suggestedModel && aiSuggestion.suggestedModel !== 'Unknown'
                                      ? aiSuggestion.suggestedModel
                                      : prev.model,
                                  color: aiSuggestion.detectedColor || prev.color,
                                  description: prev.description || aiSuggestion.characteristics || '',
                                }
                              : prev
                          );
                        }}
                        className="px-2.5 py-1 rounded bg-violet-600 text-white font-semibold hover:bg-violet-700"
                      >
                        Apply Suggestions
                      </button>
                    </div>
                    <div className="text-slate-700 dark:text-slate-300">
                      Name: <b>{aiSuggestion.suggestedName}</b> · Category: <b>{aiSuggestion.suggestedCategory}</b> · Brand:{' '}
                      <b>{aiSuggestion.suggestedBrand}</b> · Model: <b>{aiSuggestion.suggestedModel}</b> · Color:{' '}
                      <b>{aiSuggestion.detectedColor}</b>
                    </div>
                  </div>
                )}
              </div>

              {/* Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Product Name *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={editing.name || ''}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton fieldLabel="Product Name" defaultLang={settings.language} onConfirm={(v) => setEditing({ ...editing, name: v })} />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Barcode / QR Code (Optional)</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editing.barcode || ''}
                      onChange={(e) => setEditing({ ...editing, barcode: e.target.value })}
                      placeholder="Scan or type barcode"
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                    />
                    <VoiceInputButton fieldLabel="Product Code" mode="code" defaultLang={settings.language} onConfirm={(v) => setEditing({ ...editing, barcode: v })} />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Category</label>
                  <select
                    value={editing.category || 'General'}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Product Color</label>
                  <input
                    type="text"
                    value={editing.color || ''}
                    onChange={(e) => setEditing({ ...editing, color: e.target.value })}
                    placeholder="e.g. Midnight Titanium"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Brand</label>
                  <input
                    type="text"
                    value={editing.brand || ''}
                    onChange={(e) => setEditing({ ...editing, brand: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Model</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editing.model || ''}
                      onChange={(e) => setEditing({ ...editing, model: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton fieldLabel="Device Model" defaultLang={settings.language} onConfirm={(v) => setEditing({ ...editing, model: v })} />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Purchase Price ({settings.currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editing.purchase_price ?? 0}
                    onChange={(e) => setEditing({ ...editing, purchase_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Selling Price ({settings.currencySymbol}) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    value={editing.selling_price ?? 0}
                    onChange={(e) => setEditing({ ...editing, selling_price: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                {!editing.id && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Opening Stock Quantity</label>
                    <input
                      type="number"
                      value={editing.stock_qty ?? 0}
                      onChange={(e) => setEditing({ ...editing, stock_qty: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Minimum Stock Alert</label>
                  <input
                    type="number"
                    min={0}
                    value={editing.min_stock_alert ?? 5}
                    onChange={(e) => setEditing({ ...editing, min_stock_alert: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Supplier Information</label>
                  <input
                    type="text"
                    value={editing.supplier_info || ''}
                    onChange={(e) => setEditing({ ...editing, supplier_info: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Description</label>
                  <div className="flex gap-1.5 items-start">
                    <textarea
                      rows={2}
                      value={editing.description || ''}
                      onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton fieldLabel="Product Description" defaultLang={settings.language} onConfirm={(v) => setEditing({ ...editing, description: v })} />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Additional Notes</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editing.notes || ''}
                      onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton fieldLabel="Notes" defaultLang={settings.language} onConfirm={(v) => setEditing({ ...editing, notes: v })} />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {stockModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleAdjustStock}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">
                Adjust Stock · {stockModalProduct.product_code}
              </h3>
              <button type="button" onClick={() => setStockModalProduct(null)}><X className="w-5 h-5" /></button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {stockModalProduct.name} · Current Stock: <b className="font-mono">{stockModalProduct.stock_qty}</b>
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Quantity Change (+ to add, - to remove)</label>
              <input
                type="number"
                required
                value={stockDelta}
                onChange={(e) => setStockDelta(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Reason</label>
              <select
                value={stockReason}
                onChange={(e) => setStockReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              >
                <option value="Purchase / Restock">Purchase / Restock</option>
                <option value="Customer Return">Customer Return</option>
                <option value="Damaged / Defective">Damaged / Defective</option>
                <option value="Physical Audit Correction">Physical Audit Correction</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Notes</label>
              <input
                type="text"
                value={stockNotes}
                onChange={(e) => setStockNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setStockModalProduct(null)} className="px-4 py-2 rounded-lg text-sm">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700">
                Confirm Adjustment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Movement History Modal */}
      {movementsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white">Stock Movement Audit Log</h3>
              <button type="button" onClick={() => setMovementsOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="max-h-[65vh] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Ref Bill</th>
                    <th className="px-4 py-2.5 text-right">Change</th>
                    <th className="px-4 py-2.5 text-right">New Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2 text-slate-500">{formatDateTime(m.created_at, settings.dateFormat)}</td>
                      <td className="px-4 py-2 font-medium">{m.product_name} ({m.product_code})</td>
                      <td className="px-4 py-2">{m.reason}</td>
                      <td className="px-4 py-2 font-mono">{m.reference_bill_no || '—'}</td>
                      <td className={`px-4 py-2 text-right font-mono font-bold ${m.qty_change >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {m.qty_change > 0 ? `+${m.qty_change}` : m.qty_change}
                      </td>
                      <td className="px-4 py-2 text-right font-mono font-semibold">{m.new_qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {showImageEditor && (
        <ImageEditorModal
          title="Capture or Edit Product Photo"
          onSaveDataUrl={handleAddImageDataUrl}
          onClose={() => setShowImageEditor(false)}
        />
      )}

      {previewOriginal && (
        <div
          onClick={() => setPreviewOriginal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 cursor-pointer"
        >
          <img
            src={previewOriginal}
            alt="Original Product"
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-full rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};

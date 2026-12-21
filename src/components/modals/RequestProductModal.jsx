import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X, PackagePlus, Snowflake, Thermometer, Box, Loader2,
  Building2, MapPin, User, Mail, Search, Check
} from 'lucide-react';
import { useHq } from '../../context/HqContext';
import { useHqAuth } from '../../context/HqAuthContext';
import { useToast } from '../../context/ToastContext';
import { uploadFileToS3 } from '../../services/apiClient';

const CATEGORIES = [
  { value: 'Frozen', label: 'Frozen', desc: 'Freezer storage & frozen poultry/sides', icon: Snowflake },
  { value: 'Chilled', label: 'Chilled', desc: 'Chiller / cold-chain ingredients', icon: Thermometer },
  { value: 'Ambient', label: 'Ambient', desc: 'Dry store, sauces, spices & drinks', icon: Box }
];

const formatAddr = (address, postcode) => {
  const a = String(address || '').trim();
  const p = String(postcode || '').trim();
  if (!a && !p) return '';
  if (!a) return p;
  if (!p || a.toLowerCase().includes(p.toLowerCase())) return a;
  return `${a}, ${p}`;
};

const isGenericContact = (v) => {
  const s = String(v || '').trim().toLowerCase();
  return !s || s === 'operations lead' || s === 'n/a';
};

export default function RequestProductModal() {
  const { franchisees = [], stores = [], showProductModal, setShowProductModal, submitProductRequest, isSubmitting } = useHq();
  const { hqUser } = useHqAuth();
  const toast = useToast();

  // Franchise & Contact fields (auto-filled when selecting a registered franchise)
  const [franchisee, setFranchisee] = useState('');
  const [franchiseQuery, setFranchiseQuery] = useState('');
  const [showFranchiseDropdown, setShowFranchiseDropdown] = useState(false);
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [manufacturingAddress, setManufacturingAddress] = useState('');

  // Product fields
  const [productCode, setProductCode] = useState('');
  const [supplier, setSupplier] = useState('');
  const [code, setCode] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [siteEcCode, setSiteEcCode] = useState('');
  const [productName, setProductName] = useState('');
  const [productCategory, setProductCategory] = useState('Frozen');
  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState(['', '', '', '', '']);
  const [uploadingIdx, setUploadingIdx] = useState(null);

  const dropdownRef = useRef(null);

  const franchiseDirectory = useMemo(() => {
    const map = new Map();
    const upsert = (rawName, data = {}) => {
      const name = String(rawName || '').trim();
      if (!name) return;
      const key = name.toLowerCase().replace(/\s+/g, ' ');
      const existing = map.get(key);
      const addr = formatAddr(data.address, data.postcode);
      const phone = String(data.phone || '').replace(/\s+/g, '').length >= 5 ? String(data.phone).trim() : '';
      const contact = !isGenericContact(data.contactPerson) ? String(data.contactPerson).trim() : '';
      if (!existing) {
        map.set(key, {
          key,
          name,
          address: addr,
          contactPerson: contact,
          email: String(data.email || '').trim(),
          phone,
          storesCount: Number(data.storesCount || 0)
        });
      } else {
        if (!existing.address && addr) existing.address = addr;
        if (!existing.contactPerson && contact) existing.contactPerson = contact;
        if (!existing.email && data.email) existing.email = String(data.email).trim();
        if (!existing.phone && phone) existing.phone = phone;
        existing.storesCount = Math.max(existing.storesCount, Number(data.storesCount || 0));
      }
    };

    franchisees.forEach(f => upsert(f.name || f.franchisee, f));
    stores.forEach(s => {
      const fname = String(s.franchisee || '').trim();
      if (!fname) return;
      const key = fname.toLowerCase().replace(/\s+/g, ' ');
      const cur = map.get(key);
      if (!cur) {
        upsert(fname, { address: s.address, postcode: s.postcode, contactPerson: s.contactPerson, phone: s.contactPhone, storesCount: 1 });
      } else {
        cur.storesCount += 1;
      }
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [franchisees, stores]);

  const filteredFranchises = useMemo(() => {
    const q = franchiseQuery.trim().toLowerCase();
    if (!q) return franchiseDirectory;
    return franchiseDirectory.filter(f =>
      f.name.toLowerCase().includes(q) ||
      f.address.toLowerCase().includes(q) ||
      f.contactPerson.toLowerCase().includes(q)
    );
  }, [franchiseDirectory, franchiseQuery]);

  // Pre-fill HQ requester contact when modal opens
  useEffect(() => {
    if (showProductModal) {
      setContactPerson(prev => prev || hqUser?.fullName || '');
      setContactEmail(prev => prev || hqUser?.email || '');
      setContactPhone(prev => prev || hqUser?.phone || '');
    }
  }, [showProductModal, hqUser]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowFranchiseDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  if (!showProductModal) return null;

  const handleSelectFranchise = (fran) => {
    setFranchisee(fran.name);
    setFranchiseQuery(fran.name);
    setCompanyAddress(fran.address || '');
    setContactPerson(fran.contactPerson || hqUser?.fullName || '');
    if (fran.email) setContactEmail(fran.email);
    else if (!contactEmail && hqUser?.email) setContactEmail(hqUser.email);
    if (fran.phone) setContactPhone(fran.phone);
    setShowFranchiseDropdown(false);
  };

  const handleFileChange = async (index, e) => {
    const file = e.target.files?.[0];
    if (!file) {
      setFiles((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }
    setUploadingIdx(index);
    try {
      const uploaded = await uploadFileToS3(file, 'hq-products');
      setFiles((prev) => {
        const next = [...prev];
        next[index] = uploaded.url || uploaded.name;
        return next;
      });
      toast.success(`Uploaded "${uploaded.name}" to AWS S3.`, 'File Uploaded');
    } catch (err) {
      toast.error(err.message || 'Failed to upload file to AWS S3.', 'Upload Error');
    } finally {
      setUploadingIdx(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const resolvedFranchise = (franchisee || franchiseQuery).trim();
    if (!resolvedFranchise || !productName.trim() || !productCategory || !supplier.trim()) return;
    const ok = await submitProductRequest({
      franchisee: resolvedFranchise,
      contactPerson: contactPerson.trim(),
      contactEmail: contactEmail.trim(),
      contactPhone: contactPhone.trim(),
      companyAddress: companyAddress.trim(),
      manufacturingAddress: manufacturingAddress.trim(),
      productCode,
      supplier,
      code,
      manufacturer,
      siteEcCode,
      productName,
      productCategory,
      notes,
      files: files.filter(Boolean)
    });
    if (ok) {
      setFranchisee('');
      setFranchiseQuery('');
      setCompanyAddress('');
      setManufacturingAddress('');
      setContactPerson(hqUser?.fullName || '');
      setContactEmail(hqUser?.email || '');
      setContactPhone(hqUser?.phone || '');
      setProductCode('');
      setSupplier('');
      setCode('');
      setManufacturer('');
      setSiteEcCode('');
      setProductName('');
      setProductCategory('Frozen');
      setNotes('');
      setFiles(['', '', '', '', '']);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col border border-stone-200 overflow-hidden">
        {/* Header */}
        <div className="bg-[#0f1117] text-white px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#c8102e] flex items-center justify-center">
              <PackagePlus className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold">New Product</h3>
              <p className="text-[11px] text-stone-400">Select Requesting Franchise &amp; Product Details for HFA Approval</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowProductModal(false)}
            className="p-1.5 text-stone-400 hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {/* Requesting Franchise / Company Section */}
          <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#c8102e]" />
                <span>Requesting Franchise / Company</span>
                <span className="text-[#c8102e]">*</span>
              </label>
              <span className="text-[10px] font-semibold text-stone-400">
                Auto-fills address &amp; contact for HFA Logsheet
              </span>
            </div>

            <div className="relative" ref={dropdownRef}>
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="text"
                required
                value={franchiseQuery}
                onFocus={() => setShowFranchiseDropdown(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  setFranchiseQuery(val);
                  setFranchisee(val);
                  setShowFranchiseDropdown(true);
                }}
                placeholder="Search franchise group (e.g. Adil Group, Demipower Ltd) or enter company name..."
                className="w-full h-10 pl-10 pr-8 text-sm rounded-xl border border-stone-300 bg-white focus:border-[#c8102e] outline-none font-medium"
              />
              {franchiseQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setFranchiseQuery('');
                    setFranchisee('');
                    setShowFranchiseDropdown(true);
                  }}
                  className="absolute right-2.5 top-2.5 p-0.5 text-stone-400 hover:text-stone-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {showFranchiseDropdown && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-stone-200 rounded-2xl shadow-xl max-h-56 overflow-y-auto divide-y divide-stone-100">
                  {filteredFranchises.length > 0 ? (
                    filteredFranchises.map((fran) => {
                      const isSelected = franchisee.toLowerCase() === fran.name.toLowerCase();
                      return (
                        <button
                          key={fran.key}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectFranchise(fran);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 hover:bg-rose-50/70 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                            isSelected ? 'bg-rose-50' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-stone-900 truncate">{fran.name}</div>
                            <div className="text-[11px] text-stone-500 truncate">
                              {fran.address || 'No HQ address on file'}
                              {fran.contactPerson ? ` • ${fran.contactPerson}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {fran.storesCount > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-stone-100 text-stone-600">
                                {fran.storesCount} {fran.storesCount === 1 ? 'store' : 'stores'}
                              </span>
                            )}
                            {isSelected && <Check className="w-3.5 h-3.5 text-[#c8102e]" />}
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="px-3.5 py-3 text-xs text-stone-500">
                      No matching registered franchise — "{franchiseQuery}" will be submitted as custom franchise/company.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Contact Person <span className="text-[#c8102e]">*</span>
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Operations / QA contact name"
                    className="w-full h-9 pl-8 pr-3 text-xs rounded-xl border border-stone-200 bg-white focus:border-[#c8102e] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Contact Email <span className="text-[#c8102e]">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="contact@franchise.co.uk"
                    className="w-full h-9 pl-8 pr-3 text-xs rounded-xl border border-stone-200 bg-white focus:border-[#c8102e] outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Company / Franchise Address <span className="text-[#c8102e]">*</span>
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    placeholder="Registered head office address & postcode"
                    className="w-full h-9 pl-8 pr-3 text-xs rounded-xl border border-stone-200 bg-white focus:border-[#c8102e] outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Manufacturing Address <span className="text-stone-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={manufacturingAddress}
                  onChange={(e) => setManufacturingAddress(e.target.value)}
                  placeholder="Production facility address if different from company address"
                  className="w-full h-9 px-3 text-xs rounded-xl border border-stone-200 bg-white focus:border-[#c8102e] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Category Picker */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
              Category <span className="text-[#c8102e]">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const selected = productCategory === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => setProductCategory(cat.value)}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#c8102e] bg-rose-50/70 ring-2 ring-rose-200'
                        : 'border-stone-200 bg-stone-50/50 hover:border-stone-300'
                    }`}
                  >
                    <Icon className={`w-4 h-4 mb-1 ${selected ? 'text-[#c8102e]' : 'text-stone-400'}`} />
                    <div className={`text-xs font-bold ${selected ? 'text-[#c8102e]' : 'text-stone-800'}`}>
                      {cat.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Product Name <span className="text-[#c8102e]">*</span>
              </label>
              <input
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Enter product name"
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-200 focus:border-[#c8102e] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Supplier <span className="text-[#c8102e]">*</span>
              </label>
              <input
                type="text"
                required
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Enter supplier name"
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-200 focus:border-[#c8102e] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Product Code</label>
              <input
                type="text"
                value={productCode}
                onChange={(e) => setProductCode(e.target.value)}
                placeholder="KFC Product Code"
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-200 focus:border-[#c8102e] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Code</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Reference Code"
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-200 focus:border-[#c8102e] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Manufacturer</label>
              <input
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="Manufacturer name"
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-200 focus:border-[#c8102e] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Site EC Code</label>
              <input
                type="text"
                value={siteEcCode}
                onChange={(e) => setSiteEcCode(e.target.value)}
                placeholder="e.g. UK 4022 EC"
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-200 focus:border-[#c8102e] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">Comment</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Enter compliance notes or Halal certificate details..."
              className="w-full p-3 text-sm rounded-xl border border-stone-200 focus:border-[#c8102e] outline-none"
            />
          </div>

          {/* 5 File Uploads matching kfcrequest.hfa-portals.com */}
          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">
              Supporting Files (up to 5 attachments)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {files.map((fname, idx) => (
                <div key={idx} className="p-2 rounded-xl border border-dashed border-stone-300 bg-stone-50/70">
                  <input
                    type="file"
                    onChange={(e) => handleFileChange(idx, e)}
                    className="w-full text-[11px] text-stone-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-semibold file:bg-[#0f1117] file:text-white"
                  />
                  {fname && <div className="text-[10px] text-emerald-700 truncate mt-1">{fname}</div>}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowProductModal(false)}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-stone-600 bg-stone-100 hover:bg-stone-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-[#c8102e] hover:bg-[#a60d26] disabled:opacity-70 inline-flex items-center gap-2 shadow-sm cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSubmitting ? 'Submitting...' : 'Submit'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

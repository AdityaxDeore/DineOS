'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Archive, Pencil, Plus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, Modal, Spinner } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';

interface CategoryRow {
  id: string;
  name: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
}

export default function AdminCategoriesPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/categories', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) setCategories(json.categories || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void loadCategories(), 0);
    return () => clearTimeout(t);
  }, [loadCategories]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (cat: CategoryRow) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setIsActive(cat.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const endpoint = editing ? `/api/admin/categories/${editing.id}` : '/api/admin/categories';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          isActive,
          displayOrder: editing ? editing.displayOrder : categories.length + 1,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || 'Could not save category', kind: 'error' });
        return;
      }
      toast({ title: editing ? 'Category updated' : 'Category created', kind: 'success' });
      setModalOpen(false);
      await loadCategories();
    } finally {
      setSubmitting(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    setCategories(copy);

    await fetch('/api/admin/categories/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: copy.map((c) => c.id) }),
    });
    await loadCategories();
  };

  const handleArchive = async (cat: CategoryRow) => {
    const res = await fetch(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: json.error || 'Cannot archive category', kind: 'error' });
      return;
    }
    toast({ title: `Archived "${cat.name}"`, kind: 'success' });
    await loadCategories();
  };

  if (loading) return <Spinner label="Loading menu categories..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium text-[#171717]">Menu categories</h1>
          <p className="text-sm text-[#525252]">
            Organize and reorder sections shown on the digital dining menu
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          Add category
        </Button>
      </div>

      {categories.length === 0 ? (
        <EmptyState
          title="No categories yet"
          subtitle="Create menu categories such as Starters, Main Course, and Beverages."
          action={<Button onClick={openCreate}>Add first category</Button>}
        />
      ) : (
        <Card className="divide-y divide-[#171717]/8">
          {categories.map((cat, idx) => (
            <div key={cat.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[#737373]">#{idx + 1}</span>
                  <h2 className="text-sm font-semibold text-[#171717]">{cat.name}</h2>
                  <Badge tone={cat.isActive ? 'green' : 'neutral'}>
                    {cat.isActive ? 'Visible' : 'Hidden'}
                  </Badge>
                </div>
                {cat.description && <p className="text-xs text-[#525252]">{cat.description}</p>}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={idx === 0}
                  onClick={() => void handleMove(idx, -1)}
                  aria-label={`Move ${cat.name} up`}
                >
                  <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={idx === categories.length - 1}
                  onClick={() => void handleMove(idx, 1)}
                  aria-label={`Move ${cat.name} down`}
                >
                  <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Button>
                <Button size="sm" variant="outline" onClick={() => openEdit(cat)}>
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void handleArchive(cat)}>
                  <Archive className="h-3.5 w-3.5 text-[#dc2626]" strokeWidth={1.75} />
                  Archive
                </Button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Create category'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Category name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Starters"
          />
          <Input
            label="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Small plates and tandoor appetizers"
          />
          <label className="flex items-center justify-between rounded-lg border border-[#171717]/10 px-3.5 py-2.5 text-sm">
            <span>Visible on customer menu</span>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-[#c2410c]"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save category
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

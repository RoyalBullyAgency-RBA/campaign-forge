import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { logActivity } from "@/lib/activity";
import { ProductFormData } from "@/lib/schemas/product";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { ProductCard } from "@/components/products/ProductCard";
import { ProductForm } from "@/components/products/ProductForm";
import { AiFormGuide } from "@/components/shared/AiFormGuide";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Search, Package, Info } from "lucide-react";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";

type SortOption = "newest" | "oldest" | "name";

export default function ProductsPage() {
  const { user, activeTeamId, isActiveTeamOwner } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("newest");
  const [showCreate, setShowCreate] = useState(false);
  const [pendingSuggestions, setPendingSuggestions] = useState<{ id: number; items: { field: string; value: unknown }[] } | null>(null);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [affectedCampaignCount, setAffectedCampaignCount] = useState(0);

  const isMemberMode = !!activeTeamId && !isActiveTeamOwner;

  const { data: teamOwner } = useQuery({
    queryKey: ["team-owner", activeTeamId],
    enabled: isMemberMode && !!activeTeamId,
    queryFn: async () => {
      const { data: team } = await supabase.from("teams").select("owner_id").eq("id", activeTeamId!).single();
      if (!team) return null;
      // Try to fetch profile (may fail under RLS for members) — fallback to bare id
      const { data: profile } = await supabase.from("profiles").select("id, full_name, email").eq("id", team.owner_id).maybeSingle();
      return profile ?? { id: team.owner_id, full_name: null as string | null, email: null as string | null };
    },
  });

  async function openDeleteDialog(productId: string) {
    try {
      const { count } = await supabase
        .from("campaigns")
        .select("*", { count: "exact", head: true })
        .eq("product_id", productId)
        .eq("user_id", user!.id);
      setAffectedCampaignCount(count ?? 0);
      setDeletingId(productId);
    } catch (err: any) {
      toast.error("Could not check linked campaigns: " + err.message);
    }
  }

  const { data: products = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["products", activeTeamId, user?.id, isMemberMode],
    queryFn: async () => {
      const targetUserId = isMemberMode && teamOwner ? teamOwner.id : user!.id;
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("user_id", targetUserId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user?.id && (!isMemberMode || !!teamOwner),
  });

  const { data: campaignCounts = {} } = useQuery({
    queryKey: ["product-campaign-counts", products.map((p: any) => p.id).join(",")],
    queryFn: async () => {
      const ids = (products as any[]).map((p) => p.id);
      if (ids.length === 0) return {};
      const { data } = await supabase.from("campaigns").select("product_id").in("product_id", ids);
      const counts: Record<string, number> = {};
      data?.forEach((c: any) => { counts[c.product_id] = (counts[c.product_id] || 0) + 1; });
      return counts;
    },
    enabled: products.length > 0,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["dashboard-product-count"] });
  };

  const toFields = (data: ProductFormData) => ({
    name: data.name,
    category: data.category || null,
    description: data.description,
    key_features: data.key_features as unknown as Json,
    benefits: data.benefits as unknown as Json,
    pricing: data.pricing || null,
    usp: data.usp || null,
    offer_details: data.offer_details || null,
    brand_voice: data.brand_voice || null,
    call_to_action: data.call_to_action || null,
    notes: data.notes || null,
  });

  const createMutation = useMutation({
    mutationFn: async (data: ProductFormData) => {
      const { data: created, error } = await supabase.from("products").insert([{ user_id: user!.id, ...toFields(data) }]).select().single();
      if (error) throw error;
      return created;
    },
    onSuccess: (created) => { toast.success("Product created"); setShowCreate(false); invalidate(); logActivity({ actorUserId: user!.id, entityType: "product", entityId: created.id, action: "created" }); },
    onError: (err: any) => toast.error(err.message),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: ProductFormData }) => {
      const fields = toFields(data);
      const { error } = await supabase.from("products").update(fields).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Product updated"); const eid = editingProduct?.id; setEditingProduct(null); invalidate(); logActivity({ actorUserId: user!.id, entityType: "product", entityId: eid, action: "updated" }); },
    onError: (err: any) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("products").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Product deleted"); const did = deletingId; setDeletingId(null); invalidate(); logActivity({ actorUserId: user!.id, entityType: "product", entityId: did!, action: "deleted" }); },
    onError: (err: any) => toast.error(err.message),
  });

  const duplicateMutation = useMutation({
    mutationFn: async (source: any) => {
      const { error } = await supabase.from("products").insert([{
        user_id: user!.id, name: `${source.name} (Copy)`, category: source.category,
        description: source.description, key_features: source.key_features, benefits: source.benefits,
        pricing: source.pricing, usp: source.usp, offer_details: source.offer_details,
        brand_voice: source.brand_voice, call_to_action: source.call_to_action, notes: source.notes,
      }]);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Product duplicated"); invalidate(); },
    onError: (err: any) => toast.error(err.message),
  });

  const filtered = (products as any[])
    .filter((p) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) || (p.category ?? "").toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  if (isLoading) return <LoadingState message="Loading products..." />;
  if (isError) return <ErrorState onRetry={refetch} />;

  const toFormData = (p: any): Partial<ProductFormData> => ({
    name: p.name, category: p.category ?? "", description: p.description,
    key_features: (p.key_features as string[]) ?? [], benefits: (p.benefits as string[]) ?? [],
    pricing: p.pricing ?? "", usp: p.usp ?? "", offer_details: p.offer_details ?? "",
    brand_voice: p.brand_voice ?? "", call_to_action: p.call_to_action ?? "", notes: p.notes ?? "",
  });

  return (
    <div>
      <PageHeader title="Products" description="Manage the products and services you market">
        {!isMemberMode && (
          <Button onClick={() => { setShowCreate(true); }} className="gradient-primary text-primary-foreground gap-2">
            <Plus className="h-4 w-4" /> New Product
          </Button>
        )}
      </PageHeader>

      {isMemberMode && teamOwner && (
        <div className="glass-panel rounded-xl p-4 mb-6 flex items-start gap-3 border border-info/30">
          <div className="rounded-lg bg-info/10 p-2 shrink-0">
            <Info className="h-4 w-4 text-info" />
          </div>
          <p className="text-sm text-foreground">
            You're viewing <strong>{teamOwner.full_name ?? teamOwner.email ?? "the team owner"}'s</strong> products. As a team member, you can use these in your campaigns but cannot edit them.
          </p>
        </div>
      )}

      {products.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); }} placeholder="Search products..." className="pl-10 bg-card border-border" />
          </div>
          <Select value={sort} onValueChange={(v) => { setSort(v as SortOption); }}>
            <SelectTrigger className="w-full sm:w-[160px] bg-card border-border"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="name">Name A–Z</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {filtered.length === 0 && products.length === 0 ? (
        isMemberMode ? (
          <EmptyState icon={Package} title="No products yet" description="The team owner hasn't created any products yet." />
        ) : (
          <EmptyState icon={Package} title="No products yet" description="Add your first product or service to pair with avatars for campaign generation." actionLabel="Add Product" onAction={() => { setShowCreate(true); }} />
        )
      ) : filtered.length === 0 ? (
        <EmptyState icon={Search} title="No results" description="Try a different search term." />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              campaignCount={campaignCounts[product.id] ?? 0}
              onClick={() => { navigate(`/products/${product.id}`); }}
              onEdit={isMemberMode ? undefined : () => { setEditingProduct(product); }}
              onDuplicate={isMemberMode ? undefined : () => { duplicateMutation.mutate(product); }}
              onDelete={isMemberMode ? undefined : () => openDeleteDialog(product.id)}
              readOnly={isMemberMode}
            />
          ))}
        </div>
      )}

      <Dialog open={showCreate} onOpenChange={(open) => { setShowCreate(open); if (!open) setPendingSuggestions(null); }}>
        <DialogContent className="bg-background border-border max-w-6xl w-[95vw] max-h-[90vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b border-border">
            <DialogTitle className="text-foreground">Create Product</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_400px] gap-0 flex-1 min-h-0 overflow-hidden">
            <div className="overflow-y-auto px-6 py-4 min-h-0">
              <ProductForm
                onSubmit={async (d) => { await createMutation.mutateAsync(d); }}
                onCancel={() => { setShowCreate(false); }}
                isSubmitting={createMutation.isPending}
                submitLabel="Create Product"
                pendingSuggestions={pendingSuggestions}
              />
            </div>
            <div className="border-l border-border bg-card/20 p-3 min-h-0 hidden md:flex md:flex-col overflow-hidden">
              <AiFormGuide
                formType="product"
                onApplySuggestions={(items) => { setPendingSuggestions({ id: Date.now(), items }); }}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingProduct} onOpenChange={(o) => { if (!o) setEditingProduct(null); }}>
        <DialogContent className="bg-background border-border max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="text-foreground">Edit Product</DialogTitle></DialogHeader>
          {editingProduct && (
            <ProductForm initialData={toFormData(editingProduct)} onSubmit={async (d) => { await updateMutation.mutateAsync({ id: editingProduct.id, data: d }); }} onCancel={() => { setEditingProduct(null); }} isSubmitting={updateMutation.isPending} submitLabel="Save Changes" />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletingId} onOpenChange={(o) => { if (!o) setDeletingId(null); }}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Delete Product</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {affectedCampaignCount === 0
                ? "This product is not used by any campaigns. Deleting it is safe."
                : `⚠️ Warning: ${String(affectedCampaignCount)} campaign(s) use this product. This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (deletingId) deleteMutation.mutate(deletingId); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {affectedCampaignCount > 0 ? `Delete & Affect ${String(affectedCampaignCount)} Campaign(s)` : "Delete Product"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

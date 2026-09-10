import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { logActivity } from "@/lib/activity";
import { ProductFormData } from "@/lib/schemas/product";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ProductForm } from "@/components/products/ProductForm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, Megaphone, Package, DollarSign, Sparkles, Target, FolderOpen } from "lucide-react";
import { EntityFileExplorer } from "@/components/files/EntityFileExplorer";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);

  const { data: product, isLoading, isError, refetch } = useQuery({
    queryKey: ["product", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*").eq("id", id!).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!id && !!user?.id,
  });

  const { data: campaigns = [] } = useQuery({
    queryKey: ["product-campaigns", id],
    queryFn: async () => {
      const { data } = await supabase.from("campaigns").select("id, name, status, created_at").eq("product_id", id!).order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!id,
  });

  const updateMutation = useMutation({
    mutationFn: async (data: ProductFormData) => {
      const { error } = await supabase
        .from("products")
        .update({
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
        })
        .eq("id", id!);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Product updated");
      setShowEdit(false);
      qc.invalidateQueries({ queryKey: ["product", id] });
      qc.invalidateQueries({ queryKey: ["products"] });
      logActivity({ actorUserId: user!.id, entityType: "product", entityId: id!, action: "updated" });
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (isLoading) return <LoadingState message="Loading product..." />;
  if (isError) return <ErrorState onRetry={refetch} />;
  if (!product) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <Package className="h-12 w-12 text-muted-foreground" />
        <h2 className="text-xl font-bold text-foreground">Product not found</h2>
        <Button variant="outline" onClick={() => navigate("/products")} className="border-border gap-2">
          <ArrowLeft className="h-4 w-4" /> Back to Products
        </Button>
      </div>
    );
  }

  const features = (product.key_features as string[]) ?? [];
  const benefits = (product.benefits as string[]) ?? [];
  const canEdit = product.user_id === user?.id;

  const TAG_COLOR_MAP: Record<string, string> = {
    info: "bg-info/10 text-info",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    primary: "bg-primary/10 text-primary",
  };

  const TagList = ({ items, color = "info" }: { items: string[]; color?: string }) => (
    <div className="flex flex-wrap gap-1.5">
      {items.length === 0 ? (
        <span className="text-xs text-muted-foreground italic">None added</span>
      ) : items.map((item, i) => (
        <span key={i} className={`inline-block text-xs rounded-md px-2 py-0.5 ${TAG_COLOR_MAP[color] ?? TAG_COLOR_MAP.info}`}>{item}</span>
      ))}
    </div>
  );

  return (
    <div>
      <div className="mb-4">
        <Button variant="ghost" onClick={() => navigate("/products")} className="text-muted-foreground gap-1.5 -ml-2">
          <ArrowLeft className="h-4 w-4" /> Products
        </Button>
      </div>

      <PageHeader title={product.name} description={product.category || "Product / Service"}>
        {canEdit && (
          <Button variant="outline" onClick={() => setShowEdit(true)} className="border-border">
            Edit
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-5">
          <Section title="Description">
            <p className="text-sm text-foreground whitespace-pre-wrap">{product.description}</p>
          </Section>

          <Section title="Key Features" icon={<Sparkles className="h-4 w-4 text-info" />}>
            <TagList items={features} />
          </Section>

          <Section title="Benefits" icon={<Target className="h-4 w-4 text-success" />}>
            <TagList items={benefits} color="success" />
          </Section>

          {product.usp && (
            <Section title="Unique Selling Proposition">
              <p className="text-sm text-foreground">{product.usp}</p>
            </Section>
          )}

          {product.offer_details && (
            <Section title="Offer Details">
              <p className="text-sm text-foreground whitespace-pre-wrap">{product.offer_details}</p>
            </Section>
          )}

          {product.brand_voice && (
            <Section title="Brand Voice">
              <p className="text-sm text-foreground">{product.brand_voice}</p>
            </Section>
          )}

          {product.call_to_action && (
            <Section title="Call to Action">
              <span className="inline-block text-sm font-medium text-primary bg-primary/10 px-3 py-1 rounded-lg">{product.call_to_action}</span>
            </Section>
          )}

          {product.notes && (
            <Section title="Notes">
              <p className="text-sm text-foreground whitespace-pre-wrap">{product.notes}</p>
            </Section>
          )}

          <ProductFilesCard
            productId={product.id}
            ownerId={product.user_id}
            currentUserId={user?.id ?? null}
            onOpen={() => setFilesOpen(true)}
          />
          <EntityFileExplorer
            entityType="product"
            entityId={product.id}
            ownerId={product.user_id}
            currentUserId={user?.id ?? null}
            open={filesOpen}
            onOpenChange={setFilesOpen}
          />
        </div>

        <div className="space-y-5">
          {product.pricing && (
            <div className="glass-panel rounded-xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-warning" /> Pricing
              </h3>
              <p className="text-lg font-bold text-foreground">{product.pricing}</p>
            </div>
          )}

          <div className="glass-panel rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-primary" /> Related Campaigns
            </h3>
            {campaigns.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No campaigns use this product yet</p>
            ) : (
              <div className="space-y-2">
                {campaigns.map((c: any) => (
                  <button key={c.id} onClick={() => navigate(`/campaigns/${c.id}`)} className="w-full flex items-center justify-between rounded-lg border border-border p-2.5 text-left hover:bg-muted/50 transition-colors">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-foreground truncate">{c.name}</p>
                      <p className="text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}</p>
                    </div>
                    <StatusBadge status={c.status} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Info</h3>
            <div className="text-xs text-muted-foreground space-y-1">
              <p>Created {formatDistanceToNow(new Date(product.created_at), { addSuffix: true })}</p>
              <p>Updated {formatDistanceToNow(new Date(product.updated_at), { addSuffix: true })}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Edit Dialog */}
      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        <DialogContent className="bg-background border-border max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-foreground">Edit Product</DialogTitle>
          </DialogHeader>
          <ProductForm
            initialData={{
              name: product.name,
              category: product.category ?? "",
              description: product.description,
              key_features: features,
              benefits,
              pricing: product.pricing ?? "",
              usp: product.usp ?? "",
              offer_details: product.offer_details ?? "",
              brand_voice: product.brand_voice ?? "",
              call_to_action: product.call_to_action ?? "",
              notes: product.notes ?? "",
            }}
            onSubmit={async (data) => { await updateMutation.mutateAsync(data); }}
            onCancel={() => setShowEdit(false)}
            isSubmitting={updateMutation.isPending}
            submitLabel="Save Changes"
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="glass-panel rounded-xl p-5 space-y-3">
      <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
        {icon}
        {title}
      </h3>
      {children}
    </div>
  );
}

function ProductFilesCard({
  productId,
  ownerId,
  currentUserId,
  onOpen,
}: {
  productId: string;
  ownerId: string;
  currentUserId: string | null;
  onOpen: () => void;
}) {
  const { data: counts } = useQuery({
    queryKey: ["product-files-summary", productId],
    queryFn: async () => {
      const [filesRes, foldersRes] = await Promise.all([
        (supabase as any).from("product_files").select("id", { count: "exact", head: true }).eq("product_id", productId),
        (supabase as any).from("product_folders").select("id", { count: "exact", head: true }).eq("product_id", productId),
      ]);
      return {
        files: filesRes.count ?? 0,
        folders: foldersRes.count ?? 0,
      };
    },
    enabled: !!productId,
  });

  const { canManageActiveTeam } = useAuth();
  const isOwner = (!!currentUserId && currentUserId === ownerId) || canManageActiveTeam;
  const fileCount = counts?.files ?? 0;
  const folderCount = counts?.folders ?? 0;

  return (
    <div className="glass-panel rounded-xl p-5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground">Context Files</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          {fileCount} {fileCount === 1 ? "file" : "files"} · {folderCount}{" "}
          {folderCount === 1 ? "folder" : "folders"}. Used as context when generating campaigns.
        </p>
      </div>
      <Button
        size="sm"
        onClick={onOpen}
        className="gradient-primary text-primary-foreground gap-1.5 shrink-0"
      >
        <FolderOpen className="h-3.5 w-3.5" />
        {isOwner ? "Open Product Files" : "View Files"}
      </Button>
    </div>
  );
}

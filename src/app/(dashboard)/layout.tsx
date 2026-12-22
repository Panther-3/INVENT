import { AuthGuard } from "@/components/auth/auth-guard";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { BusinessBootstrap } from "@/components/layout/business-bootstrap";
import { OutboxSync } from "@/components/layout/outbox-sync";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <div className="flex h-screen overflow-hidden bg-background">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
        </div>
      </div>
      <CartDrawer />
      <BusinessBootstrap />
      <OutboxSync />
    </AuthGuard>
  );
}
import {
  LayoutDashboard,
  Boxes,
  ShoppingCart,
  Undo2,
  Users,
  Truck,
  Wallet,
  FileBarChart,
  FolderOpen,
  Settings,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/types";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  roles?: Role[]; // if omitted, visible to all roles
}

export const navItems: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Inventory", href: "/inventory", icon: Boxes },
  { label: "Point of Sale", href: "/pos", icon: ShoppingCart, roles: ["SUPER_ADMIN", "BUSINESS_OWNER", "MANAGER", "CASHIER"] },
  { label: "Returns", href: "/returns", icon: Undo2, roles: ["SUPER_ADMIN", "BUSINESS_OWNER", "MANAGER", "CASHIER"] },
  { label: "Customers", href: "/customers", icon: Users },
  { label: "Suppliers", href: "/suppliers", icon: Truck },
  { label: "Finance", href: "/finance", icon: Wallet, roles: ["SUPER_ADMIN", "BUSINESS_OWNER", "ACCOUNTANT", "MANAGER"] },
  { label: "Reports", href: "/reports", icon: FileBarChart },
  { label: "Documents", href: "/documents", icon: FolderOpen },
  { label: "Settings", href: "/settings", icon: Settings, roles: ["SUPER_ADMIN", "BUSINESS_OWNER"] },
];
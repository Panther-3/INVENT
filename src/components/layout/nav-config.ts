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
import type { Permission } from "@/lib/permissions";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  permission: Permission; // shown only to roles that have this permission
}

export const navItems: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard:view" },
  { label: "Inventory", href: "/inventory", icon: Boxes, permission: "inventory:view" },
  { label: "Point of Sale", href: "/pos", icon: ShoppingCart, permission: "pos:use" },
  { label: "Returns", href: "/returns", icon: Undo2, permission: "returns:use" },
  { label: "Customers", href: "/customers", icon: Users, permission: "customers:view" },
  { label: "Suppliers", href: "/suppliers", icon: Truck, permission: "suppliers:view" },
  { label: "Finance", href: "/finance", icon: Wallet, permission: "finance:view" },
  { label: "Reports", href: "/reports", icon: FileBarChart, permission: "reports:view" },
  { label: "Documents", href: "/documents", icon: FolderOpen, permission: "documents:view" },
  { label: "Settings", href: "/settings", icon: Settings, permission: "settings:view" },
];
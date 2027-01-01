import {
  LayoutDashboard, Upload, ArrowLeftRight, Tags, BarChart3, Settings, Sun, Moon, Monitor, Menu, X,
  ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CalendarDays, Download, Plus, Search,
  Pencil, Trash2, Check, TriangleAlert, Info, Sparkles, Eye, Tag, Users, Receipt, Home, Utensils, Wallet,
  TrendingUp, TrendingDown, RefreshCw, ArrowUp, ArrowDown, Copy, FileText, ShieldCheck, PanelLeftClose,
  PanelLeftOpen, ListFilter, CircleCheck, CircleAlert, LogOut, User, UserPlus, KeyRound, Lock, Mail, ArrowRight
} from 'lucide-react';

const ICONS = {
  dashboard: LayoutDashboard, upload: Upload, transactions: ArrowLeftRight, categories: Tags, reports: BarChart3, settings: Settings,
  sun: Sun, moon: Moon, monitor: Monitor, menu: Menu, close: X, chevronDown: ChevronDown, chevronLeft: ChevronLeft,
  chevronRight: ChevronRight, chevronsLeft: ChevronsLeft, chevronsRight: ChevronsRight, calendar: CalendarDays,
  download: Download, plus: Plus, search: Search, edit: Pencil, trash: Trash2, check: Check, alert: TriangleAlert,
  info: Info, sparkles: Sparkles, eye: Eye, tag: Tag, users: Users, receipt: Receipt, home: Home, utensils: Utensils,
  wallet: Wallet, trendUp: TrendingUp, trendDown: TrendingDown, refresh: RefreshCw, arrowUp: ArrowUp, arrowDown: ArrowDown,
  copy: Copy, file: FileText, shield: ShieldCheck, collapse: PanelLeftClose, expand: PanelLeftOpen, filter: ListFilter,
  circleCheck: CircleCheck, circleAlert: CircleAlert, logout: LogOut, user: User, userPlus: UserPlus, key: KeyRound,
  lock: Lock, mail: Mail, arrowRight: ArrowRight
};

export function Icon({ name, size = 18, strokeWidth = 2, className = '' }) {
  const C = ICONS[name] || Info;
  return <C size={size} strokeWidth={strokeWidth} className={'icon ' + className} aria-hidden="true" />;
}

export const VIEW_ICONS = { dashboard: LayoutDashboard, upload: Upload, transactions: ArrowLeftRight, categories: Tags, reports: BarChart3, settings: Settings };

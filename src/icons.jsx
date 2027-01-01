import {
  LayoutDashboard, Upload, ArrowLeftRight, Tags, BarChart3, Settings, Sun, Moon, Monitor, Menu, X,
  ChevronDown, ChevronUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CalendarDays, Download, Plus, Search,
  Pencil, Trash2, Check, TriangleAlert, Info, Sparkles, Eye, EyeOff, Tag, Users, Receipt, Home, Utensils, Wallet,
  TrendingUp, TrendingDown, RefreshCw, ArrowUp, ArrowDown, Copy, FileText, ShieldCheck, PanelLeftClose,
  PanelLeftOpen, ListFilter, CircleCheck, CircleAlert, LogOut, User, UserPlus, KeyRound, Lock, Mail, ArrowRight,
  Rows3, ShoppingBag, Car, Plane, HeartPulse, GraduationCap, Gift, Dumbbell, Zap, Phone, Clapperboard,
  Briefcase, PiggyBank, CircleDollarSign, Banknote, SlidersHorizontal
} from 'lucide-react';

const ICONS = {
  dashboard: LayoutDashboard, upload: Upload, transactions: ArrowLeftRight, categories: Tags, reports: BarChart3, settings: Settings,
  sun: Sun, moon: Moon, monitor: Monitor, menu: Menu, close: X, chevronDown: ChevronDown, chevronUp: ChevronUp, chevronLeft: ChevronLeft,
  chevronRight: ChevronRight, chevronsLeft: ChevronsLeft, chevronsRight: ChevronsRight, calendar: CalendarDays,
  download: Download, plus: Plus, search: Search, edit: Pencil, trash: Trash2, check: Check, alert: TriangleAlert,
  info: Info, sparkles: Sparkles, eye: Eye, eyeOff: EyeOff, tag: Tag, users: Users, receipt: Receipt, home: Home, utensils: Utensils,
  wallet: Wallet, trendUp: TrendingUp, trendDown: TrendingDown, refresh: RefreshCw, arrowUp: ArrowUp, arrowDown: ArrowDown,
  copy: Copy, file: FileText, shield: ShieldCheck, collapse: PanelLeftClose, expand: PanelLeftOpen, filter: ListFilter,
  circleCheck: CircleCheck, circleAlert: CircleAlert, logout: LogOut, user: User, userPlus: UserPlus, key: KeyRound,
  lock: Lock, mail: Mail, arrowRight: ArrowRight, rows: Rows3, shoppingBag: ShoppingBag, car: Car, plane: Plane,
  heartPulse: HeartPulse, graduationCap: GraduationCap, gift: Gift, dumbbell: Dumbbell, zap: Zap, phone: Phone,
  clapperboard: Clapperboard, briefcase: Briefcase, piggyBank: PiggyBank, dollar: CircleDollarSign, banknote: Banknote,
  sliders: SlidersHorizontal
};

export function Icon({ name, size = 18, strokeWidth = 2, className = '' }) {
  const C = ICONS[name] || Info;
  return <C size={size} strokeWidth={strokeWidth} className={'icon ' + className} aria-hidden="true" />;
}

export const VIEW_ICONS = { dashboard: LayoutDashboard, upload: Upload, transactions: ArrowLeftRight, categories: Tags, reports: BarChart3, settings: Settings };

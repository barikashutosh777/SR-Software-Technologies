import { BedDouble, CalendarCheck, Clock, Cloud, Code2, FileText, Globe, GraduationCap, Headset, LineChart, MessageCircle, Rocket, ShieldCheck, Smartphone, Sparkles, Users, Wallet, Zap, type LucideIcon } from 'lucide-react';
import type { SiteIcon } from '@/types';

export const SITE_ICONS: Record<SiteIcon, LucideIcon> = {
  users: Users, wallet: Wallet, calendar: CalendarCheck, bed: BedDouble, chart: LineChart, shield: ShieldCheck, message: MessageCircle, clock: Clock,
  cloud: Cloud, smartphone: Smartphone, file: FileText, sparkles: Sparkles, graduation: GraduationCap, headset: Headset, code: Code2, rocket: Rocket, globe: Globe, zap: Zap,
};
export const SITE_ICON_NAMES = Object.keys(SITE_ICONS) as SiteIcon[];

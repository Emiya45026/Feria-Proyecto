
import { Globe, Boxes, Layers, Calendar, BarChart2, LineChart, MapPin, Settings, User, Bell, Database, Info, BookOpen, Cpu, Activity, Radar, Network } from "lucide-react";

export const mainMenuItems = [
  {
    id: 'uptime-monitoring',
    path: '/dashboard',
    icon: Globe,
    translationKey: 'uptimeMonitoring',
    color: 'text-purple-400',
    hasNavigation: true
  },
  {
    id: 'assets-command',
    path: '/assets',
    icon: Cpu,
    translationKey: 'assetsCommand',
    color: 'text-cyan-400',
    hasNavigation: true
  },
  {
    id: 'topology-3d',
    path: '/topology',
    icon: Network,
    translationKey: 'topology3d',
    color: 'text-emerald-400',
    hasNavigation: true
  },
  {
    id: 'down-low-analyzer',
    path: '/analyzer',
    icon: Activity,
    translationKey: 'downLowAnalyzer',
    color: 'text-amber-400',
    hasNavigation: true
  },
  {
    id: 'direct-tools',
    path: '/tools',
    icon: Radar,
    translationKey: 'directTools',
    color: 'text-emerald-400',
    hasNavigation: true,
    technicalOnly: true
  },
  {
    id: 'instance-monitoring',
    path: '/instance-monitoring',
    icon: Boxes,
    translationKey: 'instanceMonitoring',
    color: 'text-blue-400',
    hasNavigation: true
  },
  {
    id: 'ssl-domain',
    path: '/ssl-domain',
    icon: Layers,
    translationKey: 'sslDomain',
    color: 'text-cyan-400',
    hasNavigation: true
  },
  {
    id: 'schedule-incident',
    path: '/schedule-incident',
    icon: Calendar,
    translationKey: 'scheduleIncident',
    color: 'text-emerald-400',
    hasNavigation: true
  },
  {
    id: 'operational-page',
    path: '/operational-page',
    icon: BarChart2,
    translationKey: 'operationalPage',
    color: 'text-amber-400',
    hasNavigation: true
  },
  {
    id: 'regional-monitoring',
    path: '/regional-monitoring',
    icon: MapPin,
    translationKey: 'regionalMonitoring',
    color: 'text-indigo-400',
    hasNavigation: true
  },
  {
    id: 'reports',
    path: '/reports',
    icon: LineChart,
    translationKey: 'reports',
    color: 'text-rose-400',
    hasNavigation: true
  }
];

export const settingsMenuItems = [
  {
    id: 'general',
    icon: Settings,
    translationKey: 'generalSettings'
  },
  {
    id: 'users',
    icon: User,
    translationKey: 'userManagement'
  },
  {
    id: 'notifications',
    icon: Bell,
    translationKey: 'notificationSettings'
  },
  {
    id: 'templates',
    icon: BookOpen,
    translationKey: 'alertsTemplates'
  },
  {
    id: 'data-retention',
    icon: Database,
    translationKey: 'dataRetention'
  },
  {
    id: 'about',
    icon: Info,
    translationKey: 'aboutSystem'
  }
];
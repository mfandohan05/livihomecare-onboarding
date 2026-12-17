import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import {
    NavigationMenu,
    NavigationMenuItem,
    NavigationMenuList,
    NavigationMenuLink,
} from '@/components/ui/navigation-menu'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LayoutDashboard, Users, LogOut, ChevronDown, Map, Logs, Menu, BookOpen, GraduationCap, Loader2, Settings, FileSpreadsheet, Megaphone } from 'lucide-react'
import { APP_VERSION } from '@/version'
import { getCachedBranding } from '@/lib/branding'
import { useCompany } from '@/context/CompanyContext'

export default function AdminLayout({ children }) {
    const navigate = useNavigate()
    const location = useLocation()
    const [adminName, setAdminName] = useState('');
    const [adminRole, setAdminRole] = useState('');
    const { companyName, primaryColor, secondaryColor, logoUrl, hasAccess, loading } = useCompany();

    useEffect(() => {
        const fetchAdmin = async () => {
            const { data: { session } } = await supabase.auth.getSession()
            if (!session) return

            const { data } = await supabase
                .from('admin_users')
                .select('name, role, company_id')
                .eq('id', session.user.id)
                .single()

            if (data) {
                setAdminName(data.name);
                setAdminRole(data.role);
            }
        }
        fetchAdmin();
    }, [])

    useEffect(() => {
        let timeout

        const resetTimer = () => {
            clearTimeout(timeout)
            timeout = setTimeout(async () => {
                await supabase.auth.signOut()
                navigate('/admin/login')
            }, 30 * 60 * 1000)
        }

        window.addEventListener('mousemove', resetTimer)
        window.addEventListener('keydown', resetTimer)
        window.addEventListener('click', resetTimer)
        resetTimer()

        return () => {
            clearTimeout(timeout)
            window.removeEventListener('mousemove', resetTimer)
            window.removeEventListener('keydown', resetTimer)
            window.removeEventListener('click', resetTimer)
        }
    }, [])

    const handleSignOut = async () => {
        await supabase.auth.signOut()
        navigate('/admin/login')
    }

    const navItems = !hasAccess ? [] : [
        { label: 'Dashboard', path: '/admin/dashboard', icon: LayoutDashboard },
        { label: 'Employees', path: '/admin/employees', icon: Users },
        { label: 'Reports', path: '/admin/reports', icon: FileSpreadsheet },
        { label: 'Broadcast', path: '/admin/broadcast', icon: Megaphone },
        { label: 'Caregiver Map', path: '/admin/map', icon: Map },
        { label: 'Training', path: '/admin/training', icon: GraduationCap },
        ...(adminRole === 'superadmin' ? [{ label: 'Logs', path: '/admin/logs', icon: Logs }] : []),
        { label: 'How-To Guide', path: '/admin/help', icon: BookOpen },
    ]

    const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/')

    const PRIMARY_COUNT = 4
    const moreItems = navItems.slice(PRIMARY_COUNT)
    const moreActive = moreItems.some((item) => isActive(item.path))
    const linkClass = (active) => `flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium cursor-pointer transition-colors ${active
        ? 'bg-[var(--secondary-bg)] text-[var(--primary-color)]'
        : 'text-muted-foreground hover:text-foreground hover:bg-muted'
        }`

    if (loading && !getCachedBranding()?.companyName) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-muted/30">
            <div className="bg-white border-b border-border px-4 sm:px-6 md:px-8 py-3 flex items-center justify-between gap-2 sticky top-0 z-50">
                <div className="flex items-center gap-3 md:gap-8 min-w-0">
                    <div className="flex items-center gap-2.5 cursor-pointer min-w-0" onClick={() => navigate(hasAccess ? '/admin/dashboard' : '/admin/billing')}>
                        <img src={logoUrl} alt={companyName + " logo"} className="w-9 h-9 md:w-[50px] md:h-[50px] object-contain shrink-0" />
                        <div className="min-w-0">
                            <p className="font-semibold text-sm leading-none truncate">{companyName}</p>
                            <p className="text-xs text-muted-foreground leading-none mt-0.5 hidden lg:block truncate">RSOnboard Admin Portal v.{APP_VERSION}</p>
                        </div>
                    </div>

                    <NavigationMenu className="hidden lg:flex">
                        <NavigationMenuList>
                            {navItems.map((item, index) => (
                                <NavigationMenuItem key={item.path} className={index >= PRIMARY_COUNT ? 'hidden xl:block' : undefined}>
                                    <NavigationMenuLink onClick={() => navigate(item.path)} className={linkClass(isActive(item.path))}>
                                        <item.icon className="w-4 h-4" />
                                        {item.label}
                                    </NavigationMenuLink>
                                </NavigationMenuItem>
                            ))}
                            {moreItems.length > 0 && (
                                <NavigationMenuItem className="xl:hidden">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <button className={`${linkClass(moreActive)} outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-color)]`}>
                                                More
                                                <ChevronDown className="w-3 h-3" />
                                            </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="start" className="w-48">
                                            {moreItems.map((item) => (
                                                <DropdownMenuItem
                                                    key={item.path}
                                                    onClick={() => navigate(item.path)}
                                                    className={`flex items-center gap-2 cursor-pointer focus:bg-[var(--primary-color)] focus:text-white ${isActive(item.path) ? 'text-[var(--primary-color)]' : ''}`}
                                                >
                                                    <item.icon className="w-4 h-4" />
                                                    {item.label}
                                                </DropdownMenuItem>
                                            ))}
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </NavigationMenuItem>
                            )}
                        </NavigationMenuList>
                    </NavigationMenu>
                </div>

                <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                    {hasAccess && <div className="lg:hidden">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button
                                    aria-label="Open navigation menu"
                                    className="flex items-center justify-center w-9 h-9 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-color)]"
                                >
                                    <Menu className="w-5 h-5" />
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                {navItems.map((item) => (
                                    <DropdownMenuItem
                                        key={item.path}
                                        onClick={() => navigate(item.path)}
                                        className={`flex items-center gap-2 cursor-pointer focus:bg-[var(--primary-color)] focus:text-white ${isActive(item.path) ? 'text-[var(--primary-color)]' : ''}`}
                                    >
                                        <item.icon className="w-4 h-4" />
                                        {item.label}
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>}

                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <button className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors px-2 py-1.5 rounded-md hover:bg-muted outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-color)]">
                                <div className="w-7 h-7 rounded-full bg-[var(--primary-color)] flex items-center justify-center text-white text-xs font-medium shrink-0">
                                    {adminName ? adminName.split(' ').map(n => n[0]).join('').slice(0, 2) : '?'}
                                </div>
                                <span className="hidden lg:inline">Hi, {adminName ? adminName.split(' ')[0] : '...'}</span>
                                <ChevronDown className="w-3 h-3 shrink-0" />
                            </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                            {adminRole === 'superadmin' && (
                                <DropdownMenuItem
                                    onClick={() => navigate('/admin/billing')}
                                    className="flex items-center gap-2 cursor-pointer focus:bg-[var(--primary-color)] focus:text-white"
                                >
                                    <Settings className="w-4 h-4" />
                                    Manage
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                                onClick={handleSignOut}
                                className="flex items-center gap-2 text-red-600 focus:bg-[var(--primary-color)] cursor-pointer"
                            >
                                <LogOut className="w-4 h-4" />
                                Sign out
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            <div className="max-w-6xl mx-auto px-4 sm:px-6 md:px-8 py-6 md:py-10">
                {children}
            </div>
        </div>
    )
}
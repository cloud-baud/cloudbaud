import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/ui/table';
import { Badge } from '@/shared/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs';

import { RefreshCw, ChevronRight, Save, FileDown, Printer, Filter, Plus, Pencil, Trash2, SlidersHorizontal } from 'lucide-react';
import { Ribbon, RibbonButton, RibbonSeparator, RibbonGroup } from 'synolic.core/blueprints'; // Import Ribbon
import { Button } from '@/shared/ui/button'; // Import Button for toggle
import { getChartOfAccounts } from '../api/taxService';
import { listSpokeEntities } from '@/shared/lib/spokeEntitiesClient';

// Helper for type colors
const getTypeColor = (type) => {
    switch (type) {
        case 'ASSET': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
        case 'LIABILITY': return 'bg-amber-100 text-amber-800 border-amber-200';
        case 'EQUITY': return 'bg-blue-100 text-blue-800 border-blue-200';
        case 'INCOME': 
        case 'REVENUE': return 'bg-green-100 text-green-800 border-green-200';
        case 'EXPENSE': return 'bg-red-100 text-red-800 border-red-200';
        default: return 'bg-slate-100 text-slate-800';
    }
};

const AccountingDashboard = () => {
    const [accounts, setAccounts] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('ALL');
    const [showRibbon, setShowRibbon] = useState(true); // Ribbon Toggle State

    useEffect(() => {
        const fetchData = async () => {
            setIsLoading(true);
            try {
                let data = await getChartOfAccounts();
                if (!Array.isArray(data) || data.length === 0) {
                    data = await listSpokeEntities('coa_account', { limit: 500 });
                }
                const sorted = (data || []).sort((a, b) => {
                    const typeOrder = { 'ASSET': 1, 'LIABILITY': 2, 'EQUITY': 3, 'INCOME': 4, 'REVENUE': 4, 'EXPENSE': 5 };
                    const tA = typeOrder[a.type] || 99;
                    const tB = typeOrder[b.type] || 99;
                    if (tA !== tB) return tA - tB;
                    return (a.sort_order || 9999) - (b.sort_order || 9999);
                });
                setAccounts(sorted);
            } catch (error) {
                console.error("Failed to load COA:", error);
                setAccounts([]);
            } finally {
                setIsLoading(false);
            }
        };
        fetchData();
    }, []);

    const filterAccounts = (type) => {
        if (type === 'ALL') return accounts;
        if (type === 'REVENUE') return accounts.filter(a => a.type === 'REVENUE' || a.type === 'INCOME');
        return accounts.filter(a => a.type === type);
    };

    const currentCount = filterAccounts(activeTab).length;

    const AccountTable = ({ data }) => (
        <div className="rounded-md border">
            <Table>
                <TableHeader>
                    <TableRow className="bg-muted/50">
                        <TableHead className="w-[100px]">Code</TableHead>
                        <TableHead>Account Name</TableHead>
                        <TableHead className="w-[150px]">Type</TableHead>
                        <TableHead className="w-[150px]">Section</TableHead>
                        <TableHead className="text-right">Balance</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {isLoading ? (
                        <TableRow>
                            <TableCell colSpan={5} className="h-24 text-center">
                                <div className="flex items-center justify-center gap-2 text-muted-foreground">
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                    Loading Ledger...
                                </div>
                            </TableCell>
                        </TableRow>
                    ) : data.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                                No accounts found in this category.
                            </TableCell>
                        </TableRow>
                    ) : (
                        data.map((account) => (
                            <TableRow key={account.id} className="group hover:bg-muted/50 transition-colors">
                                <TableCell className="font-mono text-xs text-slate-500">
                                    {account.sort_order || '---'}
                                </TableCell>
                                <TableCell className="font-medium text-foreground">
                                    {account.name}
                                </TableCell>
                                <TableCell>
                                    <Badge variant="outline" className={getTypeColor(account.type)}>
                                        {account.type}
                                    </Badge>
                                </TableCell>
                                <TableCell className="text-muted-foreground text-sm capitalization">
                                    {account.section || 'General'}
                                </TableCell>
                                <TableCell className="text-right font-mono text-muted-foreground">
                                    ---
                                </TableCell>
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
    );

    const AccountsTabContent = ({ data }) => {
        // Get unique sections
        const sections = Array.from(new Set(data.map(account => account.section || 'General'))).sort();
        
        // If only one section (or no sections), just show the table
        if (sections.length <= 1) {
            return (
                <div className="p-6">
                    <AccountTable data={data} />
                </div>
            );
        }

        return (
            <Tabs defaultValue="ALL_SECTIONS" className="w-full">
                <div className="px-6 py-2 border-b border-border bg-muted/30">
                    <TabsList className="bg-muted h-8 p-0.5 inline-flex w-auto justify-start">
                        <TabsTrigger value="ALL_SECTIONS" className="text-xs h-7 px-3 data-[state=active]:bg-background shadow-sm">All</TabsTrigger>
                        {sections.map(section => (
                            <TabsTrigger key={section} value={section} className="text-xs h-7 px-3 whitespace-nowrap data-[state=active]:bg-background shadow-sm">{section}</TabsTrigger>
                        ))}
                    </TabsList>
                </div>
                
                <div className="p-6">
                    <TabsContent value="ALL_SECTIONS" className="mt-0">
                        <AccountTable data={data} />
                    </TabsContent>
                    
                    {sections.map(section => (
                        <TabsContent key={section} value={section} className="mt-0">
                            <AccountTable data={data.filter(a => (a.section || 'General') === section)} />
                        </TabsContent>
                    ))}
                </div>
            </Tabs>
        );
    };

    return (
        <div className="p-8 max-w-[1600px] mx-auto space-y-4 animate-in fade-in duration-500">
            {/* Ribbon Integration */}
            <div className="flex justify-end mb-2">
                 <Button 
                    variant="ghost" 
                    size="sm" 
                    onClick={() => setShowRibbon(!showRibbon)}
                    className="text-muted-foreground hover:text-foreground mb-1"
                >
                    {showRibbon ? 'Hide Ribbon' : 'Show Ribbon'}
                </Button>
            </div>

            {showRibbon && (
                <Ribbon
                    className="mb-6"
                    defaultTab="home"
                    tabs={[
                        {
                            id: 'home',
                            label: 'Home',
                            content: (
                                <>
                                    <RibbonButton icon={Save} label="Save" disabled />
                                    <RibbonButton icon={RefreshCw} label="Refresh" onClick={() => window.location.reload()} />
                                    <RibbonSeparator />
                                    <RibbonButton icon={Plus} label="New Account" />
                                    <RibbonButton icon={Pencil} label="Edit" disabled />
                                    <RibbonButton icon={Trash2} label="Delete" disabled />
                                </>
                            )
                        },
                        {
                            id: 'report',
                            label: 'Reports',
                            content: (
                                <>
                                    <RibbonButton icon={FileDown} label="Export CSV" />
                                    <RibbonButton icon={FileDown} label="Export PDF" />
                                    <RibbonButton icon={Printer} label="Print" />
                                </>
                            )
                        },
                        {
                            id: 'view',
                            label: 'View',
                            content: (
                                <>
                                    <RibbonButton icon={Filter} label="Filter" />
                                    <RibbonButton icon={SlidersHorizontal} label="Group By" />
                                </>
                            )
                        }
                    ]}
                />
            )}

            {/* Breadcrumb Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span>Finance</span>
                    <ChevronRight className="h-4 w-4" />
                    <span>Accounting</span>
                    <ChevronRight className="h-4 w-4" />
                    <span className="font-semibold text-foreground">Chart of Accounts</span>
                </div>
                <div className="text-xs font-mono text-muted-foreground">
                    <span className="font-medium text-foreground">{currentCount}</span> Accounts
                </div>
            </div>

            <Tabs defaultValue="ALL" className="w-full" onValueChange={setActiveTab}>
                <Card className="border-border shadow-sm overflow-hidden min-h-[500px]">
                    <div className="px-6 pt-4 pb-2">
                        <TabsList>
                            <TabsTrigger value="ALL">All Accounts</TabsTrigger>
                            <TabsTrigger value="ASSET">Assets</TabsTrigger>
                            <TabsTrigger value="LIABILITY">Liabilities</TabsTrigger>
                            <TabsTrigger value="EQUITY">Equity</TabsTrigger>
                            <TabsTrigger value="REVENUE">Revenue</TabsTrigger>
                            <TabsTrigger value="EXPENSE">Expenses</TabsTrigger>
                        </TabsList>
                    </div>
                    <CardContent className="p-0">
                        <TabsContent value="ALL" className="mt-0 p-6">
                            <AccountTable data={filterAccounts('ALL')} />
                        </TabsContent>
                        <TabsContent value="ASSET" className="mt-0">
                            <AccountsTabContent data={filterAccounts('ASSET')} />
                        </TabsContent>
                        <TabsContent value="LIABILITY" className="mt-0">
                            <AccountsTabContent data={filterAccounts('LIABILITY')} />
                        </TabsContent>
                        <TabsContent value="EQUITY" className="mt-0">
                            <AccountsTabContent data={filterAccounts('EQUITY')} />
                        </TabsContent>
                        <TabsContent value="REVENUE" className="mt-0">
                            <AccountsTabContent data={filterAccounts('REVENUE')} />
                        </TabsContent>
                        <TabsContent value="EXPENSE" className="mt-0">
                            <AccountsTabContent data={filterAccounts('EXPENSE')} />
                        </TabsContent>
                    </CardContent>
                </Card>
            </Tabs>
        </div>
    );
};

export default AccountingDashboard;


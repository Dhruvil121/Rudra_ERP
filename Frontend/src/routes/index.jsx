import { createBrowserRouter, Navigate } from "react-router-dom";
import MainAdminDashboard from "../pages/MainAdminDashboard";
import Products from "../pages/Products";
import Orders from "../pages/Orders";
import Customers from "../pages/Customers";
import { AppLayout } from "../layout/AppLayout";
import InventoryModule from "../pages/Inventory";
import ProcessModule from "../pages/Process";
import AssemblingModule from "../pages/Assembling";
import DispatchModule from "../pages/Dispatch";
import ReportsModule from "../pages/Reports";
import SettingsModule from "../pages/Settings";
import MarketplaceLeads from "../pages/MarketplaceLeads";
import { ProtectedRoute } from "../components/auth/ProtectedRoute";
import { HomeEntry } from "../components/auth/HomeEntry";
import Login from "../pages/Login";
import BOM from "../pages/BOM";
import { RouteErrorBoundary } from "../components/common/RouteErrorBoundary";

const router = createBrowserRouter([
    { path: "/login", element: <Login />, errorElement: <RouteErrorBoundary /> },
    {
        path: "/",
        element: <ProtectedRoute />,
        errorElement: <RouteErrorBoundary />,
        children: [
            {
                element: <AppLayout />,
                errorElement: <RouteErrorBoundary />,
                children: [
                    {
                        index: true,
                        element: <HomeEntry />
                    },
                    {
                        path: "/main-admin",
                        element: <ProtectedRoute requireMainAdmin />,
                        children: [{ index: true, element: <MainAdminDashboard /> }]
                    },
                    {
                        path: "/orders",
                        element: <ProtectedRoute module="order" />,
                        children: [{ index: true, element: <Orders /> }]
                    },
                    {
                        path: "/customers",
                        element: <ProtectedRoute module="customer" />,
                        children: [{ index: true, element: <Customers /> }]
                    },
                    {
                        path: "/products",
                        element: <ProtectedRoute module="product" />,
                        children: [{ index: true, element: <Products /> }]
                    },
                    {
                        path: "/inventory",
                        element: <ProtectedRoute module="inventory" />,
                        children: [{ index: true, element: <InventoryModule /> }]
                    },
                    {
                        path: "/process",
                        element: <ProtectedRoute module="process" />,
                        children: [{ index: true, element: <ProcessModule /> }]
                    },
                    {
                        path: "/assembling",
                        element: <ProtectedRoute module="assembling" />,
                        children: [{ index: true, element: <AssemblingModule /> }]
                    },
                    {
                        path: "/dispatch",
                        element: <ProtectedRoute module="dispatch" />,
                        children: [{ index: true, element: <DispatchModule /> }]
                    },
                    {
                        path: "/reports",
                        element: <ProtectedRoute module="reports" />,
                        children: [{ index: true, element: <ReportsModule /> }]
                    },
                    {
                        path: "/leads",
                        element: <ProtectedRoute module="leads" />,
                        children: [{ index: true, element: <MarketplaceLeads /> }]
                    },
                    {
                        path: "/admin",
                        element: <ProtectedRoute requireMainAdmin />,
                        children: [{ index: true, element: <SettingsModule /> }]
                    },
                    {
                        path: "/settings",
                        element: <ProtectedRoute requireMainAdmin />,
                        children: [{ index: true, element: <SettingsModule /> }]
                    },
                    {
                        path: "/BOM",
                        element: <ProtectedRoute module="bom" />,
                        children: [{ index: true, element: <BOM /> }]
                    },
                    {
                        path: "/bom",
                        element: <ProtectedRoute module="bom" />,
                        children: [{ index: true, element: <BOM /> }]
                    },
                    {
                        path: "/billing",
                        element: <Navigate to="/" replace />
                    },
                    {
                        path: "/purchase",
                        element: <Navigate to="/" replace />
                    },
                    {
                        path: "/ledger",
                        element: <Navigate to="/" replace />
                    },
                    {
                        path: "/notes",
                        element: <Navigate to="/" replace />
                    },
                    {
                        path: "/gst-backup",
                        element: <Navigate to="/" replace />
                    },
                    {
                        path: "*",
                        element: <Navigate to="/" replace />
                    }
                ]
            }
        ]
    }
]);

export default router;
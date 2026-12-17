import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { lazy, Suspense } from "react";
import { LoaderCircle } from "lucide-react";
import AuthProvider from "./components/AuthProvider";
import ThemeProvider from "./components/ThemeProvider";
import BackgroundScene from "./components/scene/BackgroundScene";
import Sidebar from "./components/Sidebar";
import TopBar from "./components/TopBar";
import { useAuth } from "./lib/auth";
import Analyzer from "./pages/Analyzer";
import Login from "./pages/Login";
import Reports from "./pages/Reports";
import Results from "./pages/Results";
import Signup from "./pages/Signup";

// The public front page is only for signed-out visitors, so it loads separately.
const Landing = lazy(() => import("./pages/Landing"));

function FullPageSpinner() {
  return (
    <div className="state-screen full-page">
      <LoaderCircle className="spin" size={32} />
    </div>
  );
}

/**
 * The signed-in app shell. Signed-out visitors see the front page at "/"; anywhere else they're
 * sent to /login and brought back after.
 */
function RequireAuth() {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <FullPageSpinner />;
  if (!user) {
    // Signed-out visitors at "/" see the front page; everywhere else, the login.
    if (location.pathname === "/") {
      return (
        <Suspense fallback={<FullPageSpinner />}>
          <Landing />
        </Suspense>
      );
    }
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search + location.hash }}
      />
    );
  }
  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <TopBar />
        <Outlet />
      </main>
    </div>
  );
}

/** Login/sign-up pages; an already signed-in user skips straight to the analyzer. */
function GuestOnly() {
  const { user } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  if (user === undefined) return <FullPageSpinner />;
  return user ? <Navigate to={from} replace /> : <Outlet />;
}

function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <BackgroundScene>
            <Routes>
              <Route element={<GuestOnly />}>
                <Route path="/login" element={<Login />} />
                <Route path="/signup" element={<Signup />} />
              </Route>
              <Route element={<RequireAuth />}>
                <Route path="/" element={<Analyzer />} />
                <Route path="/results" element={<Results />} />
                <Route path="/reports" element={<Reports />} />
                <Route path="/reports/:id" element={<Results />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BackgroundScene>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;

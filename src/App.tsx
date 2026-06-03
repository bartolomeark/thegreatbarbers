import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Book } from './pages/Book';
import { ClientDashboard } from './pages/client/ClientDashboard';
import { BarberDashboard } from './pages/barber/BarberDashboard';
import { HeadDashboard } from './pages/head/HeadDashboard';
import { AccountContact } from './pages/AccountContact';
import { PaymentSuccess } from './pages/PaymentSuccess';
import { PaymentCancel } from './pages/PaymentCancel';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="book" element={<Book />} />
            <Route path="payment/success" element={<PaymentSuccess />} />
            <Route path="payment/cancel" element={<PaymentCancel />} />
            <Route
              path="account/contact"
              element={
                <ProtectedRoute requireContact={false}>
                  <AccountContact />
                </ProtectedRoute>
              }
            />
            <Route
              path="client"
              element={
                <ProtectedRoute roles={['client']}>
                  <ClientDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="barber"
              element={
                <ProtectedRoute roles={['barber']}>
                  <BarberDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="head"
              element={
                <ProtectedRoute roles={['head']}>
                  <HeadDashboard />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

import { Link, useSearchParams } from 'react-router-dom';
import { Card } from '../components/Card';

export function PaymentCancel() {
  const [params] = useSearchParams();
  const appointmentId = params.get('appointment_id');

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Card title="Payment cancelled">
        <p className="text-cream/80 mb-4">
          No charge was made. Your slot is held until you complete the deposit payment.
        </p>
        <Link
          to={appointmentId ? '/client' : '/book'}
          className="text-gold-light hover:underline"
        >
          {appointmentId ? 'Try payment again' : 'Back to booking'}
        </Link>
      </Card>
    </div>
  );
}

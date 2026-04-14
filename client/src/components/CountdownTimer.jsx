import { useState, useEffect } from 'react';
import './CountdownTimer.css';

export default function CountdownTimer({ deadline }) {
  const [timeLeft, setTimeLeft] = useState(calculateTimeLeft(deadline));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft(deadline));
    }, 1000);

    return () => clearInterval(timer);
  }, [deadline]);

  if (timeLeft.expired) {
    return <span className="countdown expired" id="countdown-expired">Expired</span>;
  }

  return (
    <div className="countdown" id="countdown-timer">
      <div className="countdown-segments">
        {timeLeft.days > 0 && (
          <div className="countdown-segment">
            <span className="countdown-value">{timeLeft.days}</span>
            <span className="countdown-label">d</span>
          </div>
        )}
        <div className="countdown-segment">
          <span className="countdown-value">{String(timeLeft.hours).padStart(2, '0')}</span>
          <span className="countdown-label">h</span>
        </div>
        <div className="countdown-segment">
          <span className="countdown-value">{String(timeLeft.minutes).padStart(2, '0')}</span>
          <span className="countdown-label">m</span>
        </div>
        <div className="countdown-segment">
          <span className="countdown-value">{String(timeLeft.seconds).padStart(2, '0')}</span>
          <span className="countdown-label">s</span>
        </div>
      </div>
      {timeLeft.urgent && <span className="countdown-urgent">⚠ Respond soon!</span>}
    </div>
  );
}

function calculateTimeLeft(deadline) {
  const diff = new Date(deadline) - new Date();

  if (diff <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0, urgent: false };
  }

  return {
    expired: false,
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / (1000 * 60)) % 60),
    seconds: Math.floor((diff / 1000) % 60),
    urgent: diff < 1000 * 60 * 60 * 6, // Less than 6 hours
  };
}

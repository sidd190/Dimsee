import type { LogoutButtonProps } from '../../../types/frontend';
import React, { useState } from 'react';
import useAuth from '../hooks/useAuth';
import './LogoutButton.css';

const LogoutButton = ({ 
  design = 'modern',
  size = 'medium',
  position = 'inline', // 'inline', 'fixed', or custom position object
  
  // Position props (when position is 'fixed')
  positionValues = {
    top: undefined,    // e.g., '20px', '5vh', '10%'
    right: undefined,
    bottom: undefined,
    left: undefined,
    transform: undefined  // e.g., 'translate(-50%, -50%)'
  },
  
  showUserInfo = true,
  onLogout,
  style = {},
  className = ''
}: LogoutButtonProps) => {
  const { user, signout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const [failure, setFailure] = useState('');

  // Don't render if user is not authenticated
  if (!user) return null;

  const handleLogout = async () => {
    setFailure('');
    setIsLoggingOut(true);
    try {
      const result = await signout();
      if (!result.success) setFailure(result.message || 'Sign out failed. Please retry.');
      if (onLogout) onLogout(result);
    } catch (error) {
      setFailure('Sign out failed. Please retry.');
    } finally {
      setIsLoggingOut(false);
    }
  };

  // Calculate container style based on position prop
  const getContainerStyle = (): React.CSSProperties => {
    if (position === 'inline') {
      return { 
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        ...style 
      };
    }

    if (position === 'fixed') {
      return {
        position: 'fixed',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        zIndex: 1000,
        ...positionValues,
        ...style
      };
    }

    // If position is a custom object, use it directly
    if (typeof position === 'object') {
      return {
        position: 'fixed',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        zIndex: 1000,
        ...position,
        ...style
      };
    }

    return {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      ...style
    };
  };

  // Design, size, hover and disabled styles live in LogoutButton.css
  const buttonClasses = [
    'logout-button',
    `design-${design}`,
    `size-${size}`
  ].join(' ');

  const userInfoStyle: React.CSSProperties = {
    fontSize: '14px',
    overflowWrap: 'anywhere'
  };

  const containerStyle = getContainerStyle();

  return (
    <div 
      className={className}
      style={containerStyle}
    >
      {showUserInfo && (
        <span style={userInfoStyle}>
          {user.username || user.email}
        </span>
      )}
      
      <button
        type="button"
        onClick={handleLogout}
        disabled={isLoggingOut}
        className={buttonClasses}
        title={`Sign out ${user.username || user.email}`}
      >
        {isLoggingOut ? 'Signing out...' : 'Sign Out'}
      </button>
      {failure && <span role="alert">{failure}</span>}
    </div>
  );
};

export default LogoutButton;
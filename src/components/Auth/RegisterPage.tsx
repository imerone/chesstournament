import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth, sha256 } from '../../hooks/useAuth'
import { t } from '../../i18n'
import { User, Mail, Lock, Eye, EyeOff } from 'lucide-react'

export function RegisterPage() {
  const { register, currentUser } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  // Inline Validation States
  const [nameError, setNameError] = useState<string | null>(null)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null)

  React.useEffect(() => {
    if (currentUser) {
      navigate('/')
    }
  }, [currentUser, navigate])

  const validateForm = () => {
    let valid = true
    
    // Name validation
    if (!name.trim()) {
      setNameError('Name is required')
      valid = false
    } else if (name.trim().length < 2) {
      setNameError('Name must be at least 2 characters')
      valid = false
    } else {
      setNameError(null)
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!email.trim()) {
      setEmailError('Email is required')
      valid = false
    } else if (!emailRegex.test(email)) {
      setEmailError('Please enter a valid email address')
      valid = false
    } else {
      setEmailError(null)
    }

    // Password validation
    if (!password) {
      setPasswordError('Password is required')
      valid = false
    } else if (password.length < 6) {
      setPasswordError('Password must be at least 6 characters')
      valid = false
    } else {
      setPasswordError(null)
    }

    // Confirm password validation
    if (!confirmPassword) {
      setConfirmPasswordError('Please confirm your password')
      valid = false
    } else if (password !== confirmPassword) {
      setConfirmPasswordError('Passwords do not match')
      valid = false
    } else {
      setConfirmPasswordError(null)
    }

    return valid
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!validateForm()) {
      return
    }

    setIsLoading(true)

    try {
      const hashed = await sha256(password)
      const res = await register(name, email, hashed)

      if (res.success) {
        sessionStorage.setItem('curius_toast', 'Registration successful! Welcome to Curius.')
        navigate('/')
      } else {
        setError(res.error ? t(res.error) : 'Registration failed')
      }
    } catch (err) {
      setError('An unexpected error occurred')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      background: 'transparent',
      fontFamily: "'Geist', 'Inter', sans-serif",
      padding: '24px',
      boxSizing: 'border-box',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Main Glass Card */}
      <div style={{
        width: '100%',
        maxWidth: '380px',
        background: 'rgba(255, 255, 255, 0.04)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '16px',
        padding: '32px 24px',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
        zIndex: 1,
        boxSizing: 'border-box'
      }}>
        {/* Logo and Brand */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          marginBottom: '28px'
        }}>
          {/* Elegant Mercury Gradient Orbital Ring wrapper for RegisterPage custom logo - 80px centered */}
          <div style={{
            width: '80px',
            height: '80px',
            borderRadius: '50%',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '16px',
            flexShrink: 0
          }}>
            <div style={{
              position: 'absolute',
              top: -2, left: -2, right: -2, bottom: -2,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              zIndex: 0,
              opacity: 0.8
            }} />
            <div style={{
              position: 'absolute',
              top: 0, left: 0, right: 0, bottom: 0,
              borderRadius: '50%',
              background: '#0d0d14',
              zIndex: 1
            }} />
            <img 
              src="/newlogo.png" 
              alt="Curius Logo" 
              style={{
                width: '72px',
                height: '72px',
                borderRadius: '50%',
                objectFit: 'cover',
                zIndex: 2,
                position: 'relative'
              }} 
            />
            <svg 
              style={{
                position: 'absolute',
                width: '100px',
                height: '100px',
                transform: 'rotate(-15deg)',
                zIndex: 3,
                pointerEvents: 'none'
              }} 
              viewBox="0 0 100 100" 
              fill="none" 
              xmlns="http://www.w3.org/2000/svg"
            >
              <ellipse cx="50" cy="50" rx="44" ry="8" stroke="rgba(37, 99, 235, 0.6)" strokeWidth="1" />
            </svg>
          </div>
          
          <h1 style={{
            fontSize: '22px',
            fontWeight: '300', /* Thin headings */
            color: '#f0f0f0',
            margin: '0 0 6px 0',
            letterSpacing: '0.02em',
            textTransform: 'uppercase'
          }}>
            {t('auth.registerTitle')}
          </h1>
          <p style={{
            fontSize: '11px',
            color: 'rgba(255, 255, 255, 0.5)',
            margin: 0,
            letterSpacing: '0.05em'
          }}>
            CREATE A FREE PLAYER OR ADMIN ACCOUNT
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {error && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              borderRadius: '16px',
              padding: '10px 12px',
              fontSize: '11px',
              color: '#f87171',
              lineHeight: '1.4'
            }}>
              {error}
            </div>
          )}

          {/* Name Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '10px', fontWeight: 400, color: 'rgba(255, 255, 255, 0.5)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {t('auth.name')}
            </label>
            <div style={{ position: 'relative' }}>
              <User size={14} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255, 255, 255, 0.4)' }} />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{
                  width: '100%',
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  border: nameError ? '1px solid #f87171' : '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '100px', /* Pill inputs */
                  padding: '10px 12px 10px 38px',
                  boxSizing: 'border-box',
                  fontSize: '13px',
                  color: '#ffffff',
                  outline: 'none',
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#2563eb'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.06)'
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = nameError ? '#f87171' : 'rgba(255, 255, 255, 0.08)'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.04)'
                }}
              />
            </div>
            {nameError && <span style={{ fontSize: '11px', color: '#f87171', paddingLeft: '14px' }}>{nameError}</span>}
          </div>

          {/* Email Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '10px', fontWeight: 400, color: 'rgba(255, 255, 255, 0.5)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {t('auth.email')}
            </label>
            <div style={{ position: 'relative' }}>
              <Mail size={14} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255, 255, 255, 0.4)' }} />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  width: '100%',
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  border: emailError ? '1px solid #f87171' : '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '100px', /* Pill inputs */
                  padding: '10px 12px 10px 38px',
                  boxSizing: 'border-box',
                  fontSize: '13px',
                  color: '#ffffff',
                  outline: 'none',
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#2563eb'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.06)'
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = emailError ? '#f87171' : 'rgba(255, 255, 255, 0.08)'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.04)'
                }}
              />
            </div>
            {emailError && <span style={{ fontSize: '11px', color: '#f87171', paddingLeft: '14px' }}>{emailError}</span>}
          </div>

          {/* Password Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '10px', fontWeight: 400, color: 'rgba(255, 255, 255, 0.5)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {t('auth.password')}
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={14} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255, 255, 255, 0.4)' }} />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: '100%',
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  border: passwordError ? '1px solid #f87171' : '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '100px', /* Pill inputs */
                  padding: '10px 38px 10px 38px',
                  boxSizing: 'border-box',
                  fontSize: '13px',
                  color: '#ffffff',
                  outline: 'none',
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#2563eb'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.06)'
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = passwordError ? '#f87171' : 'rgba(255, 255, 255, 0.08)'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.04)'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '14px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'rgba(255, 255, 255, 0.4)',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            {passwordError && <span style={{ fontSize: '11px', color: '#f87171', paddingLeft: '14px' }}>{passwordError}</span>}
          </div>

          {/* Confirm Password Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '10px', fontWeight: 400, color: 'rgba(255, 255, 255, 0.5)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              {t('auth.confirmPassword')}
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={14} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'rgba(255, 255, 255, 0.4)' }} />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                style={{
                  width: '100%',
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  border: confirmPasswordError ? '1px solid #f87171' : '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '100px', /* Pill inputs */
                  padding: '10px 12px 10px 38px',
                  boxSizing: 'border-box',
                  fontSize: '13px',
                  color: '#ffffff',
                  outline: 'none',
                  transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#2563eb'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.06)'
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = confirmPasswordError ? '#f87171' : 'rgba(255, 255, 255, 0.08)'
                  e.target.style.backgroundColor = 'rgba(255, 255, 255, 0.04)'
                }}
              />
            </div>
            {confirmPasswordError && <span style={{ fontSize: '11px', color: '#f87171', paddingLeft: '14px' }}>{confirmPasswordError}</span>}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            style={{
              marginTop: '8px',
              padding: '10px 20px',
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: '100px', /* Pill button */
              fontSize: '13px',
              fontWeight: 400,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              transition: 'all 200ms cubic-bezier(0.4, 0, 0.2, 1)'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = '#1d4ed8'}
            onMouseLeave={(e) => e.currentTarget.style.background = '#2563eb'}
            onMouseDown={(e) => e.currentTarget.style.transform = 'scale(0.98)'}
            onMouseUp={(e) => e.currentTarget.style.transform = 'none'}
          >
            {isLoading ? (
              <div style={{
                width: '14px',
                height: '14px',
                borderRadius: '50%',
                border: '2px solid rgba(255,255,255,0.2)',
                borderTopColor: '#ffffff',
                animation: 'spin 0.6s linear infinite'
              }} />
            ) : t('auth.register')}
          </button>
        </form>

        {/* Link to Login */}
        <div style={{
          marginTop: '24px',
          textAlign: 'center',
          fontSize: '12px',
          color: 'rgba(255, 255, 255, 0.5)'
        }}>
          {t('auth.haveAccount')}{' '}
          <Link to="/login" style={{
            color: '#2563eb',
            textDecoration: 'none',
            fontWeight: 500,
            transition: 'color 0.2s'
          }}
          onMouseEnter={(e) => e.currentTarget.style.color = '#1d4ed8'}
          onMouseLeave={(e) => e.currentTarget.style.color = '#2563eb'}
          >
            {t('auth.login')}
          </Link>
        </div>
      </div>
    </div>
  )
}
export default RegisterPage

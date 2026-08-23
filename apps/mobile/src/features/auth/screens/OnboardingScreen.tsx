// Presentation: 온보딩 — 로그인 → 약관·프로필 → Pet Setup → Ready (PRD 8.2, Design §5.1·§5.6)
//
// 2026-08-23 리디자인(로그인 화면 재디자인 요청 시안 6장):
//   ① 메인 — 인사 히어로 + 흰 카드("3초 만에 시작하기": Apple·카카오·Google 알약, 이메일 입력, CTA)
//   ② 이메일 입력(1/2) — 이메일이 비었거나 형식이 틀린 채 CTA를 누르면 오는 전용 화면
//   ③ 코드 확인(2/2) — 6칸 OTP, 재전송 타이머, 스팸함 안내
//   ④ 소셜 연결 중 — 제공자 시트가 떠 있는 동안의 오버레이
//   ⑤ 약관 동의 + 프로필(1/3) — 전체 동의·필수/선택 체크박스·문서 링크
//   ⑥ 펫 온보딩(2/3) — 아바타 원 + 카메라 배지, 이름, 종 세그먼트
// testID·단계 계약(E2E 흐름 01)은 그대로다: 로그인 단계는 `onboarding-email-input` →
// `onboarding-login-submit` → `onboarding-otp-input` → `onboarding-login-submit`, 키보드
// 내리기용 탭 대상 `onboarding-title`은 메인·코드 확인 양쪽 제목이 함께 가진다.
// Pet Setup은 create_pet RPC가 기본 루틴 5종을 시드하므로 완료 즉시 오늘 탭이 채워진다.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

import { authService, isOldEnough, type ConsentInput } from '../services/auth-service';
import { petService } from '@/features/pets/services/pet-service';
import { useActivePet } from '@/features/pets/active-pet-context';
import { pickPhoto as pickFromLibrary } from '@/lib/pick-photo';
import { isValidHandle, suggestHandle } from '@/domain/pet-handle';
import { Screen } from '@/components/Screen';
import { PillButton } from '@/components/ui';
import {
  IcArrowLeft,
  IcCamera,
  IcCheck,
  IcChevronRight,
  IcClose,
  IcMail,
  IcPaw,
  IcShield,
} from '@/components/icons';
import { colors, fonts, radius, shadow } from '@/theme';

// 시안(로그인 화면 재디자인 요청)에서 잘라낸 강아지·고양이 일러스트 — 연녹 원 포함, 배경 투명
import HERO_PETS from '../../../../assets/illustrations/hero-pets.png';

const CONSENT_DOC_VERSION = 'v1';
// 법적 문서 — legal.pawcketapp.com (도메인 확정, 문서는 placeholder 단계)
const TERMS_URL = 'https://legal.pawcketapp.com/terms';
const PRIVACY_URL = 'https://legal.pawcketapp.com/privacy';
const OTP_RESEND_SECONDS = 180;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Step = 'profile' | 'pet' | 'ready';

/** 온보딩 Ready 분기 목적지 (Design v2.0 §5.3 — KPI 퍼널 시작점) */
export type OnboardingExit = '홈' | '오늘';

interface Props {
  signedIn: boolean;
  onProfileCreated: (initialTab: OnboardingExit) => void;
}

export function OnboardingScreen({ signedIn, onProfileCreated }: Props) {
  const [step, setStep] = useState<Step>('profile');
  const [petName, setPetName] = useState<string | null>(null);

  return (
    <Screen>
      {!signedIn ? (
        <LoginStep />
      ) : step === 'profile' ? (
        <ProfileStep onDone={() => setStep('pet')} />
      ) : step === 'pet' ? (
        <PetStep
          onDone={(name) => {
            setPetName(name);
            setStep('ready');
          }}
        />
      ) : (
        <ReadyStep petName={petName} onStart={onProfileCreated} />
      )}
    </Screen>
  );
}

// ───────────────────────────── 로그인 ─────────────────────────────

type LoginPhase = 'main' | 'email' | 'verify';
type Provider = 'apple' | 'kakao' | 'google';

function LoginStep() {
  const [phase, setPhase] = useState<LoginPhase>('main');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [sending, setSending] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  // 어느 버튼이 진행 중인지 — 세 시트가 동시에 열리는 것을 한 값으로 막는다
  const [busy, setBusy] = useState<Provider | null>(null);
  const emailRef = useRef<TextInput>(null);

  // 기기·OS가 지원할 때만 노출한다 (Android·구형 iOS에서는 버튼 자체를 숨김)
  useEffect(() => {
    void authService.isAppleAuthAvailable().then(setAppleAvailable);
  }, []);

  // 키가 빌드에 들어갔는지가 곧 가용성이라 렌더 시점에 확정된다 (Apple과 달리 비동기 조회 없음)
  const kakaoAvailable = authService.isKakaoAuthAvailable();
  const googleAvailable = authService.isGoogleAuthAvailable();
  const anySocial = appleAvailable || kakaoAvailable || googleAvailable;

  /** 취소는 오류가 아니다 — 조용히 원래 화면으로 (Design §6.1 CANCELED) */
  const runSocial = async (
    provider: Provider,
    signIn: () => Promise<Awaited<ReturnType<typeof authService.signInWithApple>>>,
  ) => {
    if (busy) return;
    setBusy(provider);
    const result = await signIn();
    setBusy(null);
    if (!result.ok && result.error.code !== 'CANCELED') {
      Alert.alert('로그인 실패', result.error.message);
    }
  };

  const trimmed = email.trim();
  const emailValid = EMAIL_RE.test(trimmed);

  /** 코드 발송 — 형식이 맞을 때만. 비어 있으면 전용 입력 화면(②)으로 안내한다. */
  const requestCode = async () => {
    if (!emailValid) {
      setPhase('email');
      // 전용 화면이 뜬 뒤 포커스 — 같은 프레임에 하면 아직 마운트 전이다
      setTimeout(() => emailRef.current?.focus(), 50);
      return;
    }
    if (sending) return;
    setSending(true);
    const result = await authService.signInWithEmailOtp(trimmed);
    setSending(false);
    if (result.ok) {
      setOtp('');
      setPhase('verify');
    } else {
      Alert.alert('로그인 실패', result.error.message);
    }
  };

  const verifyCode = async () => {
    if (otp.trim().length < 6) {
      Alert.alert('6자리 코드를 입력해 주세요');
      return;
    }
    const result = await authService.verifyEmailOtp(trimmed, otp.trim());
    if (!result.ok) Alert.alert('인증 실패', '코드를 다시 확인해 주세요.');
  };

  const emailField = (
    <View style={styles.inputPill}>
      <IcMail width={20} height={20} color={colors.textSecondary} />
      <TextInput
        ref={emailRef}
        style={styles.inputPillText}
        placeholder="이메일 주소"
        placeholderTextColor={colors.textDisabled}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        returnKeyType="done"
        value={email}
        onChangeText={setEmail}
        testID="onboarding-email-input"
        accessibilityLabel="이메일 주소"
      />
      {email.length > 0 && (
        <Pressable
          onPress={() => setEmail('')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="이메일 지우기"
        >
          <IcClose width={18} height={18} color={colors.textSecondary} />
        </Pressable>
      )}
    </View>
  );

  if (phase === 'email') {
    return (
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <StepTopBar onBack={() => setPhase('main')} label="1 / 2" />
        <Text style={[styles.title, styles.centered]} testID="onboarding-title">
          이메일로 시작하기
        </Text>
        <Text style={[styles.subtitle, styles.centered]}>인증 코드를 받을 이메일을 입력해 주세요</Text>
        <View style={{ height: 24 }} />
        {emailField}
        {trimmed.length > 0 && (
          <View style={styles.validRow}>
            <View style={[styles.validDot, !emailValid && styles.validDotBad]}>
              {emailValid ? (
                <IcCheck width={12} height={12} color="#ffffff" />
              ) : (
                <IcClose width={12} height={12} color="#ffffff" />
              )}
            </View>
            <Text style={[styles.validText, !emailValid && styles.validTextBad]}>
              {emailValid ? '사용 가능한 이메일이에요' : '이메일 형식을 확인해 주세요'}
            </Text>
          </View>
        )}
        <View style={styles.notePill}>
          <IcShield width={16} height={16} color={colors.textSecondary} />
          <Text style={styles.noteText}>이메일은 계정 확인에만 사용돼요</Text>
        </View>
        <View style={{ flex: 1 }} />
        <PillButton
          title={sending ? '보내는 중…' : '인증 코드 받기'}
          disabled={sending || !emailValid}
          onPress={() => void requestCode()}
          testID="onboarding-login-submit"
        />
        <Pressable onPress={() => setPhase('main')} accessibilityRole="button">
          <Text style={styles.coralLink}>다른 방법으로 계속하기</Text>
        </Pressable>
      </ScrollView>
    );
  }

  if (phase === 'verify') {
    return (
      <VerifyPhase
        email={trimmed}
        otp={otp}
        onOtpChange={setOtp}
        onBack={() => setPhase('main')}
        onResend={async () => {
          const result = await authService.signInWithEmailOtp(trimmed);
          if (!result.ok) Alert.alert('다시 보내지 못했어요', result.error.message);
        }}
        onSubmit={() => void verifyCode()}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.loginContainer} keyboardShouldPersistTaps="handled">
        {/* 히어로 — 로고 타일 + 인사 + 아이들 */}
        <View style={styles.hero}>
          <View style={styles.heroText}>
            <View style={styles.logoTile}>
              <IcPaw width={26} height={26} color="#ffffff" />
              <Text style={styles.logoTileText}>Pawcket</Text>
            </View>
            <Text style={styles.heroTitle} testID="onboarding-title">
              반가워요, Pawcket
            </Text>
            <Text style={styles.heroSub}>우리 아이의 오늘을{'\n'}더 따뜻하게 기록해요</Text>
          </View>
          <Image source={HERO_PETS} style={styles.heroArt} resizeMode="contain" accessible={false} />
        </View>

        <View style={styles.loginCard}>
          <Text style={styles.cardTitle}>3초 만에 시작하기</Text>

          {appleAvailable && (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE}
              cornerRadius={26}
              style={styles.appleButton}
              testID="onboarding-apple-signin"
              onPress={() => void runSocial('apple', authService.signInWithApple)}
            />
          )}

          {kakaoAvailable && (
            <Pressable
              style={({ pressed }) => [styles.socialPill, styles.kakaoButton, pressed && styles.pressed]}
              testID="onboarding-kakao-signin"
              accessibilityRole="button"
              accessibilityLabel="카카오로 계속하기"
              accessibilityState={{ disabled: busy != null }}
              onPress={() => void runSocial('kakao', authService.signInWithKakao)}
            >
              <View style={styles.kakaoBubble} />
              <Text style={styles.kakaoText}>카카오로 계속하기</Text>
            </Pressable>
          )}

          {googleAvailable && (
            <Pressable
              style={({ pressed }) => [styles.socialPill, styles.outlinePill, pressed && styles.pressed]}
              testID="onboarding-google-signin"
              accessibilityRole="button"
              accessibilityLabel="Google로 계속하기"
              accessibilityState={{ disabled: busy != null }}
              onPress={() => void runSocial('google', authService.signInWithGoogle)}
            >
              <Text style={styles.googleG}>G</Text>
              <Text style={styles.socialText}>Google로 계속하기</Text>
            </Pressable>
          )}

          {anySocial && (
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>또는 이메일로</Text>
              <View style={styles.dividerLine} />
            </View>
          )}

          {emailField}

          <PillButton
            title={sending ? '보내는 중…' : '이메일로 계속하기'}
            disabled={sending}
            onPress={() => void requestCode()}
            testID="onboarding-login-submit"
            style={{ marginTop: 12 }}
          />

          <Text style={styles.legal}>
            계속하면{' '}
            <Text style={styles.legalLink} onPress={() => void Linking.openURL(TERMS_URL)}>
              이용약관
            </Text>{' '}
            및{' '}
            <Text style={styles.legalLink} onPress={() => void Linking.openURL(PRIVACY_URL)}>
              개인정보 처리방침
            </Text>
            에 동의하게 됩니다.
          </Text>

          {/* 로그인과 가입이 같은 OTP 경로다 — 링크는 이메일 칸으로 안내한다 */}
          <Pressable onPress={() => emailRef.current?.focus()} accessibilityRole="button">
            <Text style={styles.coralLink}>
              이미 계정이 있으신가요? <Text style={styles.coralLinkStrong}>로그인</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {busy && <SocialHandoffOverlay provider={busy} />}
    </View>
  );
}

/** 코드 확인(2/2) — 6칸 표시 위에 투명 입력을 얹는다. 입력 자체가 testID를 가진다. */
function VerifyPhase({
  email,
  otp,
  onOtpChange,
  onBack,
  onResend,
  onSubmit,
}: {
  email: string;
  otp: string;
  onOtpChange: (v: string) => void;
  onBack: () => void;
  onResend: () => Promise<void>;
  onSubmit: () => void;
}) {
  const [left, setLeft] = useState(OTP_RESEND_SECONDS);
  const otpRef = useRef<TextInput>(null);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const digits = otp.replace(/\D/g, '').slice(0, 6);

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <StepTopBar onBack={onBack} label="2 / 2" />
      <View style={styles.verifyHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} testID="onboarding-title">
            이메일을 확인해 주세요
          </Text>
          <Text style={styles.subtitle}>
            {email}로 보낸{'\n'}6자리 코드를 입력해 주세요
          </Text>
        </View>
        <Image source={HERO_PETS} style={styles.verifyArt} resizeMode="contain" accessible={false} />
      </View>

      <View style={styles.otpWrap}>
        <View style={styles.otpRow} pointerEvents="none">
          {Array.from({ length: 6 }).map((_, i) => {
            const filled = i < digits.length;
            const active = i === digits.length;
            return (
              <View
                key={i}
                style={[styles.otpBox, filled && styles.otpBoxFilled, active && styles.otpBoxActive]}
              >
                <Text style={styles.otpDigit}>{digits[i] ?? ''}</Text>
                {active && <View style={styles.otpCaret} />}
              </View>
            );
          })}
        </View>
        {/* 투명 글자·캐럿 숨김 — 칸 위를 덮어 어디를 눌러도 입력이 열린다. opacity를 0으로
            두면 접근성 트리에서 빠져 E2E가 칸을 못 찾는다(흐름 01). */}
        <TextInput
          ref={otpRef}
          style={styles.otpInput}
          value={digits}
          onChangeText={(v) => onOtpChange(v.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          caretHidden
          testID="onboarding-otp-input"
          accessibilityLabel="인증 코드"
        />
      </View>

      <View style={styles.resendRow}>
        {left > 0 ? (
          <Text style={styles.resendText}>
            <Text style={styles.resendTime}>
              {mm}:{ss}
            </Text>{' '}
            후 다시 보내기
          </Text>
        ) : (
          <Pressable
            onPress={() => {
              setLeft(OTP_RESEND_SECONDS);
              void onResend();
            }}
            accessibilityRole="button"
          >
            <Text style={[styles.resendText, styles.resendActive]}>다시 보내기</Text>
          </Pressable>
        )}
        <Pressable onPress={onBack} accessibilityRole="button">
          <Text style={styles.coralUnderline}>이메일 주소 수정</Text>
        </Pressable>
      </View>

      <View style={styles.spamCard}>
        <IcMail width={22} height={22} color={colors.primaryDeep} />
        <Text style={styles.spamText}>메일이 보이지 않나요?{'\n'}스팸함을 확인해 보세요.</Text>
      </View>

      <View style={{ flex: 1 }} />
      <PillButton title="인증하고 계속하기" onPress={onSubmit} testID="onboarding-login-submit" />
    </ScrollView>
  );
}

/** 소셜 연결 중(④) — 제공자 시트가 떠 있는 동안 뒤에 깔리는 화면 */
function SocialHandoffOverlay({ provider }: { provider: Provider }) {
  return (
    <View style={styles.handoff} pointerEvents="none" testID="onboarding-social-handoff">
      <View style={styles.handoffCircle}>
        <IcPaw width={96} height={96} color="#ffffff" />
        <View style={[styles.handoffBadge, provider === 'kakao' && styles.handoffBadgeKakao]}>
          <Text style={styles.handoffBadgeText}>
            {provider === 'apple' ? '' : provider === 'kakao' ? '💬' : 'G'}
          </Text>
        </View>
      </View>
      <Text style={styles.handoffTitle}>안전하게 계정을{'\n'}연결하고 있어요</Text>
      <Text style={styles.handoffSub}>잠시만 기다려 주세요</Text>
    </View>
  );
}

function StepTopBar({ onBack, label, backTestID }: { onBack?: () => void; label: string; backTestID?: string }) {
  return (
    <View style={styles.topBar}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
          testID={backTestID}
        >
          <IcArrowLeft width={26} height={26} color={colors.primaryDeep} />
        </Pressable>
      ) : (
        <View style={{ width: 26 }} />
      )}
      <Text style={styles.stepLabel}>{label}</Text>
      <View style={{ width: 26 }} />
    </View>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${Math.round(value * 100)}%` }]} />
    </View>
  );
}

// ───────────────────────────── 약관·프로필 ─────────────────────────────

function CheckBox({
  checked,
  onChange,
  testID,
  accessibilityLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  testID?: string;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      hitSlop={8}
      style={[styles.checkbox, checked && styles.checkboxOn]}
      testID={testID}
      // role=switch: iOS가 값을 "1"/"0"으로 노출해 E2E(Maestro)의 `checked` 단언이 그대로 통한다.
      // role=checkbox는 "checkbox, checked" 문자열이라 도구가 상태를 못 읽는다(흐름 01 계약).
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      accessibilityLabel={accessibilityLabel}
    >
      {checked && <IcCheck width={16} height={16} color="#ffffff" />}
    </Pressable>
  );
}

function ConsentRow({
  required,
  label,
  checked,
  onChange,
  testID,
  url,
}: {
  required: boolean;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  testID: string;
  url?: string;
}) {
  return (
    <View style={styles.consentRow}>
      <CheckBox
        checked={checked}
        onChange={onChange}
        testID={testID}
        accessibilityLabel={`${label} (${required ? '필수' : '선택'})`}
      />
      <Pressable style={styles.consentLabelWrap} onPress={() => onChange(!checked)}>
        <Text style={styles.consentText}>
          <Text style={styles.consentTag}>({required ? '필수' : '선택'}) </Text>
          {label}
        </Text>
      </Pressable>
      {url && (
        <Pressable
          onPress={() => void Linking.openURL(url)}
          hitSlop={8}
          accessibilityRole="link"
          accessibilityLabel={`${label} 전문 보기`}
        >
          <IcChevronRight width={20} height={20} color={colors.textSecondary} />
        </Pressable>
      )}
    </View>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

function ProfileStep({ onDone }: { onDone: () => void }) {
  const [birthdate, setBirthdate] = useState(''); // YYYY-MM-DD
  const [handle, setHandle] = useState('');
  const [handleHint, setHandleHint] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [agreeTos, setAgreeTos] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [consentMediaAi, setConsentMediaAi] = useState(false);
  const [consentMarketing, setConsentMarketing] = useState(false);
  const [busy, setBusy] = useState(false);

  const all = agreeTos && agreePrivacy && consentMediaAi && consentMarketing;
  const setAll = (v: boolean) => {
    setAgreeTos(v);
    setAgreePrivacy(v);
    setConsentMediaAi(v);
    setConsentMarketing(v);
  };

  // 프로필 handle 실시간 가용성 힌트 (Design §5.3 / gap C-25) — pets·community_animals와
  // 같은 네임스페이스를 check_handle이 이미 양방향으로 본다(PetStep과 동일 함수 재사용).
  // onEndEditing에서만 조회한다 — 매 키 입력마다 부르면 rate limit(30/시간)에 쉽게 닿는다.
  const checkHandleAvailability = async () => {
    const value = handle.trim();
    if (!value) {
      setHandleHint(null);
      return;
    }
    if (!isValidHandle(value)) {
      setHandleHint('소문자·숫자·_.만, 3~30자예요');
      return;
    }
    const result = await petService.checkHandle(value);
    if (result.ok) setHandleHint(result.value ? '사용할 수 있어요' : '이미 사용 중이에요');
  };

  const submit = async () => {
    const parsed = new Date(birthdate);
    if (Number.isNaN(parsed.getTime())) {
      Alert.alert('생년월일을 확인해 주세요');
      return;
    }
    if (!isOldEnough(parsed)) {
      Alert.alert('가입 불가', 'Pawcket은 만 14세 이상만 이용할 수 있어요.');
      return;
    }
    if (!agreeTos || !agreePrivacy) {
      Alert.alert('필수 약관에 각각 동의해 주세요');
      return;
    }
    const consents: ConsentInput[] = [
      { type: 'tos', granted: true, doc_version: CONSENT_DOC_VERSION },
      { type: 'privacy', granted: true, doc_version: CONSENT_DOC_VERSION },
      { type: 'media_ai_analysis', granted: consentMediaAi, doc_version: CONSENT_DOC_VERSION },
      { type: 'marketing', granted: consentMarketing, doc_version: CONSENT_DOC_VERSION },
    ];
    setBusy(true);
    const result = await authService.completeSignup({
      birthdate: parsed,
      handle: handle.trim(),
      displayName: displayName.trim(),
      timezone: 'Asia/Seoul',
      consents,
    });
    setBusy(false);
    if (result.ok) onDone();
    else Alert.alert('가입 실패', result.error.message);
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <StepTopBar label="1 / 3" />
      <View style={[styles.hero, styles.heroCompact]}>
        <View style={styles.heroText}>
          <Text style={styles.title} testID="onboarding-profile-title">
            Pawcket에 오신 걸{'\n'}환영해요
          </Text>
          <Text style={styles.subtitle}>시작하기 전에 필요한 약관과{'\n'}프로필을 확인해 주세요</Text>
        </View>
        <Image source={HERO_PETS} style={[styles.heroArt, styles.heroArtSmall]} resizeMode="contain" accessible={false} />
      </View>

      <View style={styles.card}>
        <View style={styles.consentRow}>
          <CheckBox checked={all} onChange={setAll} accessibilityLabel="전체 동의" testID="onboarding-consent-all" />
          <Pressable style={styles.consentLabelWrap} onPress={() => setAll(!all)}>
            <Text style={styles.consentAllText}>전체 동의</Text>
          </Pressable>
        </View>
        <View style={styles.cardDivider} />
        <ConsentRow
          required
          label="이용약관 동의"
          checked={agreeTos}
          onChange={setAgreeTos}
          testID="onboarding-consent-tos"
          url={TERMS_URL}
        />
        <ConsentRow
          required
          label="개인정보 처리방침 동의"
          checked={agreePrivacy}
          onChange={setAgreePrivacy}
          testID="onboarding-consent-privacy"
          url={PRIVACY_URL}
        />
        <ConsentRow
          required={false}
          label="사진·영상 AI 분석"
          checked={consentMediaAi}
          onChange={setConsentMediaAi}
          testID="onboarding-consent-media-ai"
        />
        <ConsentRow
          required={false}
          label="혜택 및 소식 받기"
          checked={consentMarketing}
          onChange={setConsentMarketing}
          testID="onboarding-consent-marketing"
        />
      </View>
      <Text style={styles.hintCenter}>동의는 설정에서 언제든 변경할 수 있어요. 위치 동의는 발견 탭에서 따로 받아요.</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitleSmall}>프로필</Text>
        <Field label="생년월일 (YYYY-MM-DD) · 만 14세 이상">
          <TextInput
            style={styles.fieldInput}
            placeholder="2000-01-01"
            placeholderTextColor={colors.textDisabled}
            value={birthdate}
            onChangeText={setBirthdate}
            testID="onboarding-birthdate-input"
            accessibilityLabel="생년월일"
          />
        </Field>
        <Field label="핸들">
          <TextInput
            style={styles.fieldInput}
            placeholder="handle"
            placeholderTextColor={colors.textDisabled}
            autoCapitalize="none"
            autoCorrect={false}
            value={handle}
            onChangeText={(next) => {
              setHandle(next);
              setHandleHint(null);
            }}
            onEndEditing={() => void checkHandleAvailability()}
            testID="onboarding-handle-input"
            accessibilityLabel="핸들"
          />
        </Field>
        {handleHint && <Text style={styles.hint}>{handleHint}</Text>}
        <Field label="표시 이름">
          <TextInput
            style={styles.fieldInput}
            placeholder="몽이 보호자"
            placeholderTextColor={colors.textDisabled}
            value={displayName}
            onChangeText={setDisplayName}
            testID="onboarding-displayname-input"
            accessibilityLabel="표시 이름"
          />
        </Field>
      </View>

      <PillButton
        title={busy ? '저장 중…' : '동의하고 시작하기'}
        disabled={busy}
        onPress={() => void submit()}
        testID="onboarding-profile-submit"
        style={styles.ctaCoralRing}
      />
    </ScrollView>
  );
}

// ───────────────────────────── 펫 ─────────────────────────────

function PetStep({ onDone }: { onDone: (petName: string | null) => void }) {
  const { setActivePetId } = useActivePet();
  const [name, setName] = useState('');
  const [species, setSpecies] = useState<'dog' | 'cat'>('dog');
  const [handle, setHandle] = useState('');
  const [handleTouched, setHandleTouched] = useState(false);
  const [handleHint, setHandleHint] = useState<string | null>(null);
  const [breed, setBreed] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** 이름 기반 자동 제안 — 사용자가 직접 수정하기 전까지만 (한글 이름은 서버 자동 생성) */
  const onNameChange = (next: string) => {
    setName(next);
    if (!handleTouched) setHandle(suggestHandle(next));
  };

  const checkHandleAvailability = async () => {
    const value = handle.trim();
    if (!value) {
      setHandleHint(null);
      return;
    }
    if (!isValidHandle(value)) {
      setHandleHint('소문자·숫자·_.만, 3~30자예요');
      return;
    }
    const result = await petService.checkHandle(value);
    if (result.ok) setHandleHint(result.value ? '사용할 수 있어요' : '이미 사용 중이에요');
  };

  const pickAvatar = async () => {
    const uri = await pickFromLibrary({ square: true });
    if (uri) setAvatarUri(uri);
  };

  const submit = async () => {
    if (!name.trim()) {
      Alert.alert('이름을 입력해 주세요');
      return;
    }
    const trimmedHandle = handle.trim();
    if (trimmedHandle && !isValidHandle(trimmedHandle)) {
      Alert.alert('handle을 확인해 주세요', '소문자·숫자·_.만, 3~30자예요.');
      return;
    }
    setBusy(true);
    // 아바타는 EXIF 소거 경로(media-ingest)로 먼저 업로드 — 실패해도 등록은 진행
    let avatarPath: string | null = null;
    if (avatarUri) {
      const uploaded = await petService.uploadAvatar(avatarUri);
      if (uploaded.ok) avatarPath = uploaded.value;
    }
    const result = await petService.createPet({
      name: name.trim(),
      species,
      birthdate: null,
      weight_kg: null,
      neutered: null,
      handle: trimmedHandle || null,
      breed: breed.trim() || null,
      bio: bio.trim() || null,
      avatarPath,
    });
    setBusy(false);
    if (result.ok) {
      setActivePetId(result.value.id); // 첫 펫 = 활성 펫 (Design v2.0 §5.2)
      onDone(result.value.name);
    } else {
      Alert.alert('등록 실패', result.error.message);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={[styles.stepLabel, styles.centered]}>2 / 3</Text>
      <ProgressBar value={2 / 3} />
      <Text style={[styles.title, styles.centered]} testID="onboarding-pet-title">
        함께할 친구를 소개해주세요
      </Text>
      <Text style={[styles.subtitle, styles.centered]}>맞춤 미션과 기록을 준비할게요</Text>

      <View style={styles.card}>
        <Pressable
          onPress={pickAvatar}
          testID="onboarding-pet-avatar"
          accessibilityRole="button"
          accessibilityLabel="프로필 사진 선택"
          style={styles.avatarWrap}
        >
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.avatar} />
          ) : (
            <View style={styles.avatar} />
          )}
          <View style={styles.avatarBadge}>
            <IcCamera width={18} height={18} color="#ffffff" />
          </View>
        </Pressable>

        <Field label="이름">
          <TextInput
            style={styles.fieldInput}
            placeholder="몽이"
            placeholderTextColor={colors.textDisabled}
            value={name}
            onChangeText={onNameChange}
            testID="onboarding-pet-name-input"
            accessibilityLabel="반려동물 이름"
          />
        </Field>

        <View style={styles.segment}>
          {(['dog', 'cat'] as const).map((s) => (
            <Pressable
              key={s}
              style={[styles.segmentItem, species === s && styles.segmentItemOn]}
              onPress={() => setSpecies(s)}
              testID={`onboarding-species-${s}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: species === s }}
              accessibilityLabel={s === 'dog' ? '강아지' : '고양이'}
            >
              <Text style={[styles.segmentText, species === s && styles.segmentTextOn]}>
                {s === 'dog' ? '강아지' : '고양이'}
              </Text>
            </Pressable>
          ))}
        </View>

        <Field label="Pawcket ID (@handle) · 비워두면 자동으로 만들어져요">
          <TextInput
            style={styles.fieldInput}
            placeholder="choco"
            placeholderTextColor={colors.textDisabled}
            autoCapitalize="none"
            autoCorrect={false}
            value={handle}
            onChangeText={(next) => {
              setHandleTouched(true);
              setHandle(next.toLowerCase());
              setHandleHint(null);
            }}
            onEndEditing={() => void checkHandleAvailability()}
            testID="onboarding-pet-handle-input"
            accessibilityLabel="펫 handle"
          />
        </Field>
        {handleHint && <Text style={styles.hint}>{handleHint}</Text>}

        <Field label="품종 (선택)">
          <TextInput
            style={styles.fieldInput}
            placeholder="골든리트리버"
            placeholderTextColor={colors.textDisabled}
            value={breed}
            onChangeText={setBreed}
            testID="onboarding-pet-breed-input"
            accessibilityLabel="품종"
          />
        </Field>
        <Field label="한 줄 소개 (선택)">
          <TextInput
            style={styles.fieldInput}
            placeholder="산책을 세상에서 제일 좋아해요"
            placeholderTextColor={colors.textDisabled}
            value={bio}
            onChangeText={setBio}
            maxLength={200}
            testID="onboarding-pet-bio-input"
            accessibilityLabel="한 줄 소개"
          />
        </Field>
      </View>

      <Text style={styles.hintCenter}>나중에 프로필에서 언제든 수정할 수 있어요</Text>
      <PillButton
        title={busy ? '등록 중…' : '다음으로'}
        disabled={busy}
        onPress={() => void submit()}
        testID="onboarding-pet-submit"
      />
      <Pressable
        onPress={() => onDone(null)}
        testID="onboarding-pet-skip"
        accessibilityRole="button"
        accessibilityLabel="반려동물 등록 건너뛰기"
      >
        <Text style={styles.skip}>나중에 등록할게요</Text>
      </Pressable>
    </ScrollView>
  );
}

// ───────────────────────────── 준비 완료 ─────────────────────────────

function ReadyStep({
  petName,
  onStart,
}: {
  petName: string | null;
  onStart: (initialTab: OnboardingExit) => void;
}) {
  return (
    <View style={[styles.container, styles.readyContainer]} testID="onboarding-ready">
      <Text style={[styles.stepLabel, styles.centered]}>3 / 3</Text>
      <ProgressBar value={1} />
      <View style={styles.readyBlob}>
        <IcPaw width={56} height={56} color={colors.primary} />
      </View>
      <Text style={[styles.title, styles.centered]}>준비 완료!</Text>
      <Text style={[styles.subtitle, styles.centered]}>
        {petName
          ? `${petName}의 프로필과 기본 미션이 준비됐어요.\n첫 미션을 완료하고 친구를 만나보세요.`
          : '프로필 탭에서 반려동물을 등록하면\n프로필과 맞춤 미션이 준비돼요.'}
      </Text>
      {/* KPI 퍼널 시작 분기 (Design v2.0 §5.3) — testID는 기존 E2E 흐름 01과 호환 */}
      <PillButton
        title="첫 미션 하러 가기"
        onPress={() => onStart('오늘')}
        testID="onboarding-ready-start"
        style={{ alignSelf: 'stretch' }}
      />
      <Pressable
        onPress={() => onStart('홈')}
        testID="onboarding-ready-explore"
        accessibilityRole="button"
        accessibilityLabel="친구들 구경하기"
      >
        <Text style={styles.skip}>친구들 구경하기</Text>
      </Pressable>
    </View>
  );
}

// ───────────────────────────── 스타일 ─────────────────────────────

const styles = StyleSheet.create({
  container: { paddingHorizontal: 20, paddingBottom: 32, gap: 8, flexGrow: 1 },
  loginContainer: { paddingHorizontal: 16, paddingBottom: 32, flexGrow: 1 },
  readyContainer: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  centered: { textAlign: 'center' },

  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  stepLabel: { fontSize: 13, fontFamily: fonts.bold, color: colors.primaryDeep },
  progressTrack: {
    alignSelf: 'stretch',
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primarySoft,
    marginHorizontal: 32,
    marginBottom: 20,
    overflow: 'hidden',
  },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },

  title: { fontSize: 26, fontFamily: fonts.bold, color: colors.textPrimary, lineHeight: 34 },
  subtitle: {
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    lineHeight: 22,
    marginBottom: 8,
  },

  // 히어로
  hero: { paddingTop: 8, paddingBottom: 12, minHeight: 184, justifyContent: 'flex-end', overflow: 'visible' },
  heroText: { gap: 6, zIndex: 1 },
  heroCompact: { minHeight: 0, paddingTop: 0 },
  logoTile: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  logoTileText: { fontSize: 9, fontFamily: fonts.bold, color: '#ffffff', marginTop: 1 },
  heroTitle: { fontSize: 27, fontFamily: fonts.bold, color: colors.textPrimary },
  heroSub: { fontSize: 15, fontFamily: fonts.regular, color: colors.textSecondary, lineHeight: 22, maxWidth: '62%' },
  // 일러스트는 텍스트 뒤(zIndex 0) 오른쪽 아래에 깔린다 — 카드가 그 아랫단을 덮는다(시안과 같은 잘림)
  heroArt: { position: 'absolute', right: -20, bottom: -12, width: 172, height: 182 },
  heroArtSmall: { width: 132, height: 140, right: -16, bottom: -8 },
  verifyHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  verifyArt: { width: 112, height: 118, marginRight: -24, marginBottom: -4 },

  // 카드
  loginCard: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: 20,
    gap: 10,
    ...shadow.card,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: 18,
    gap: 4,
    marginTop: 8,
    ...shadow.card,
  },
  cardTitle: { fontSize: 20, fontFamily: fonts.bold, color: colors.textPrimary, marginBottom: 6 },
  cardTitleSmall: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary, marginBottom: 4 },
  cardDivider: { height: 1, backgroundColor: colors.cardBorder, marginVertical: 8 },

  // 소셜 알약
  appleButton: { height: 52 },
  socialPill: {
    height: 52,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  outlinePill: { borderWidth: 1.5, borderColor: colors.primaryDeep, backgroundColor: colors.card },
  socialText: { fontSize: 16, fontFamily: fonts.bold, color: colors.textPrimary },
  // 카카오·Google은 브랜드 가이드가 색을 지정한다 — theme 토큰을 쓰지 않는 유일한 자리다.
  kakaoButton: { backgroundColor: '#fee500' },
  kakaoBubble: { width: 18, height: 16, borderRadius: 9, borderBottomLeftRadius: 3, backgroundColor: '#191919' },
  kakaoText: { fontSize: 16, fontFamily: fonts.bold, color: 'rgba(0,0,0,0.85)' },
  googleG: { fontSize: 20, fontFamily: fonts.bold, color: '#4285f4' },
  pressed: { opacity: 0.85 },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 6 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.cardBorder },
  dividerText: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDisabled },

  // 이메일 입력 알약
  inputPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
  },
  inputPillText: { flex: 1, fontSize: 16, fontFamily: fonts.regular, color: colors.textPrimary },
  validRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 8 },
  validDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  validDotBad: { backgroundColor: colors.coral },
  validText: { fontSize: 13, fontFamily: fonts.medium, color: colors.primaryDeep },
  validTextBad: { color: colors.coralText },
  notePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'center',
    backgroundColor: colors.cardSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 14,
  },
  noteText: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary },

  legal: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 4,
  },
  legalLink: { textDecorationLine: 'underline', color: colors.primaryDeep },
  coralLink: {
    textAlign: 'center',
    fontSize: 14,
    fontFamily: fonts.regular,
    color: colors.coral,
    marginTop: 10,
  },
  coralLinkStrong: { fontFamily: fonts.bold, color: colors.coralText },
  coralUnderline: { fontSize: 14, fontFamily: fonts.regular, color: colors.coralText, textDecorationLine: 'underline' },

  // OTP
  otpWrap: { marginTop: 16, height: 72, justifyContent: 'center' },
  otpRow: { flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  otpBox: {
    flex: 1,
    height: 72,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxFilled: { borderColor: colors.primarySoft },
  otpBoxActive: { borderColor: colors.primary, backgroundColor: colors.surfaceGreen },
  otpDigit: { fontSize: 30, fontFamily: fonts.bold, color: colors.primaryDeep },
  otpCaret: { position: 'absolute', width: 2, height: 30, backgroundColor: colors.primary },
  otpInput: {
    ...StyleSheet.absoluteFillObject,
    color: 'transparent',
    backgroundColor: 'transparent',
    fontSize: 1,
  },
  resendRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  resendText: { fontSize: 14, fontFamily: fonts.regular, color: colors.textSecondary },
  resendTime: { fontFamily: fonts.bold, color: colors.primaryDeep },
  resendActive: { color: colors.primaryDeep, fontFamily: fonts.bold, textDecorationLine: 'underline' },
  spamCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surfaceGreen,
    borderRadius: radius.card,
    padding: 18,
    marginTop: 20,
  },
  spamText: { flex: 1, fontSize: 15, fontFamily: fonts.regular, color: colors.textPrimary, lineHeight: 22 },

  // 소셜 연결 중
  handoff: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  handoffCircle: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  handoffBadge: {
    position: 'absolute',
    right: -6,
    top: 18,
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  handoffBadgeKakao: { backgroundColor: '#fee500' },
  handoffBadgeText: { fontSize: 22, fontFamily: fonts.bold, color: colors.textPrimary },
  handoffTitle: {
    fontSize: 22,
    fontFamily: fonts.bold,
    color: colors.textPrimary,
    textAlign: 'center',
    lineHeight: 30,
  },
  handoffSub: { fontSize: 14, fontFamily: fonts.regular, color: colors.textSecondary },

  // 약관
  consentRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  consentLabelWrap: { flex: 1 },
  consentAllText: { fontSize: 17, fontFamily: fonts.bold, color: colors.textPrimary },
  consentText: { fontSize: 15, fontFamily: fonts.bold, color: colors.textPrimary },
  consentTag: { fontFamily: fonts.regular, color: colors.textSecondary },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary },
  hintCenter: {
    fontSize: 12,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    textAlign: 'center',
    marginVertical: 10,
    lineHeight: 18,
  },
  hint: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDisabled, marginLeft: 4 },
  ctaCoralRing: { borderWidth: 2, borderColor: colors.coral, marginTop: 8 },

  // 필드(라벨 내장)
  field: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 14,
    backgroundColor: colors.cardSoft,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 4,
    marginTop: 8,
  },
  fieldLabel: { fontSize: 11, fontFamily: fonts.regular, color: colors.textSecondary },
  fieldInput: { fontSize: 16, fontFamily: fonts.medium, color: colors.textPrimary, paddingVertical: 6, paddingHorizontal: 0 },

  // 펫
  avatarWrap: { alignSelf: 'center', marginVertical: 10 },
  avatar: { width: 120, height: 120, borderRadius: 60, backgroundColor: colors.primarySoft },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: 4,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.coral,
    borderWidth: 3,
    borderColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: {
    flexDirection: 'row',
    borderWidth: 1.5,
    borderColor: colors.primaryDeep,
    borderRadius: radius.pill,
    padding: 3,
    marginTop: 12,
    backgroundColor: colors.card,
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radius.pill },
  segmentItemOn: { backgroundColor: colors.primaryDeep },
  segmentText: { fontSize: 15, fontFamily: fonts.medium, color: colors.textSecondary },
  segmentTextOn: { color: '#ffffff', fontFamily: fonts.bold },

  skip: {
    textAlign: 'center',
    marginTop: 14,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textDisabled,
    textDecorationLine: 'underline',
  },
  readyBlob: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.surfaceGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
});

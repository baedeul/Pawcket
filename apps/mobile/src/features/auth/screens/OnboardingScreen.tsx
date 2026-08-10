// Presentation: 온보딩 — 로그인 → 연령·동의 → Pet Setup → Ready (PRD 8.2, Design §5.1 Act-4/5 확정)
// Pet Setup은 create_pet RPC가 기본 루틴 5종을 시드하므로 완료 즉시 오늘 탭이 채워진다.
import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

import { authService, isOldEnough, type ConsentInput } from '../services/auth-service';
import { petService } from '@/features/pets/services/pet-service';
import { Screen } from '@/components/Screen';
import { colors, fonts, radius } from '@/theme';

const CONSENT_DOC_VERSION = 'v1';

type Step = 'profile' | 'pet' | 'ready';

interface Props {
  signedIn: boolean;
  onProfileCreated: () => void;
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

function LoginStep() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  // 어느 버튼이 진행 중인지 — 세 시트가 동시에 열리는 것을 한 값으로 막는다
  const [busy, setBusy] = useState<'apple' | 'kakao' | 'google' | null>(null);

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
    provider: 'apple' | 'kakao' | 'google',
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

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title} testID="onboarding-title">
        Pawcket
      </Text>
      <Text style={styles.subtitle}>매일의 돌봄이 추억이 되고, 그 추억이 다른 동물을 돕는 앱</Text>

      {appleAvailable && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={8}
          style={styles.appleButton}
          testID="onboarding-apple-signin"
          onPress={() => void runSocial('apple', authService.signInWithApple)}
        />
      )}

      {kakaoAvailable && (
        <Pressable
          style={styles.kakaoButton}
          testID="onboarding-kakao-signin"
          accessibilityRole="button"
          accessibilityLabel="카카오로 계속하기"
          accessibilityState={{ disabled: busy != null }}
          onPress={() => void runSocial('kakao', authService.signInWithKakao)}
        >
          <Text style={styles.kakaoText}>카카오로 계속하기</Text>
        </Pressable>
      )}

      {googleAvailable && (
        <Pressable
          style={styles.googleButton}
          testID="onboarding-google-signin"
          accessibilityRole="button"
          accessibilityLabel="Google로 계속하기"
          accessibilityState={{ disabled: busy != null }}
          onPress={() => void runSocial('google', authService.signInWithGoogle)}
        >
          <Text style={styles.googleText}>Google로 계속하기</Text>
        </Pressable>
      )}

      {anySocial && (
        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>또는</Text>
          <View style={styles.dividerLine} />
        </View>
      )}

      <TextInput
        style={styles.input}
        placeholder="이메일"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
        testID="onboarding-email-input"
        accessibilityLabel="이메일 주소"
      />
      {otpSent && (
        <TextInput
          style={styles.input}
          placeholder="인증 코드 6자리"
          keyboardType="number-pad"
          value={otp}
          onChangeText={setOtp}
          testID="onboarding-otp-input"
          accessibilityLabel="인증 코드"
        />
      )}
      <Button
        testID="onboarding-login-submit"
        title={otpSent ? '인증하기' : '이메일로 계속하기'}
        onPress={async () => {
          if (!otpSent) {
            const result = await authService.signInWithEmailOtp(email.trim());
            if (result.ok) setOtpSent(true);
            else Alert.alert('로그인 실패', result.error.message);
          } else {
            const result = await authService.verifyEmailOtp(email.trim(), otp.trim());
            if (!result.ok) Alert.alert('인증 실패', '코드를 다시 확인해 주세요.');
          }
        }}
      />
    </ScrollView>
  );
}

function ProfileStep({ onDone }: { onDone: () => void }) {
  const [birthdate, setBirthdate] = useState(''); // YYYY-MM-DD
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [agreeTos, setAgreeTos] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [consentMediaAi, setConsentMediaAi] = useState(false);
  const [consentMarketing, setConsentMarketing] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.stepBadge}>1 / 3</Text>
      <Text style={styles.title} testID="onboarding-profile-title">
        프로필 만들기
      </Text>

      <Text style={styles.label}>생년월일 (YYYY-MM-DD) — 만 14세 이상만 가입할 수 있어요</Text>
      <TextInput
        style={styles.input}
        placeholder="2000-01-01"
        value={birthdate}
        onChangeText={setBirthdate}
        testID="onboarding-birthdate-input"
        accessibilityLabel="생년월일"
      />
      <Text style={styles.label}>핸들</Text>
      <TextInput
        style={styles.input}
        placeholder="handle"
        autoCapitalize="none"
        value={handle}
        onChangeText={setHandle}
        testID="onboarding-handle-input"
        accessibilityLabel="핸들"
      />
      <Text style={styles.label}>표시 이름</Text>
      <TextInput
        style={styles.input}
        value={displayName}
        onChangeText={setDisplayName}
        testID="onboarding-displayname-input"
        accessibilityLabel="표시 이름"
      />

      <View style={styles.consentRow}>
        <Text style={styles.consentText}>[필수] 서비스 이용약관 동의</Text>
        <Switch
          value={agreeTos}
          onValueChange={setAgreeTos}
          testID="onboarding-consent-tos"
          accessibilityLabel="서비스 이용약관 동의 (필수)"
        />
      </View>
      <View style={styles.consentRow}>
        <Text style={styles.consentText}>[필수] 개인정보 수집·이용 동의</Text>
        <Switch
          value={agreePrivacy}
          onValueChange={setAgreePrivacy}
          testID="onboarding-consent-privacy"
          accessibilityLabel="개인정보 수집·이용 동의 (필수)"
        />
      </View>
      <View style={styles.consentRow}>
        <Text style={styles.consentText}>[선택] 사진·영상의 서버 전송 및 AI 분석</Text>
        <Switch
          value={consentMediaAi}
          onValueChange={setConsentMediaAi}
          testID="onboarding-consent-media-ai"
          accessibilityLabel="사진·영상의 서버 전송 및 AI 분석 동의 (선택)"
        />
      </View>
      <View style={styles.consentRow}>
        <Text style={styles.consentText}>[선택] 마케팅 정보 수신</Text>
        <Switch
          value={consentMarketing}
          onValueChange={setConsentMarketing}
          testID="onboarding-consent-marketing"
          accessibilityLabel="마케팅 정보 수신 동의 (선택)"
        />
      </View>
      <Text style={styles.hint}>위치 관련 동의는 지역 돌봄 기능을 사용할 때 별도로 받아요.</Text>

      <Button
        testID="onboarding-profile-submit"
        title="다음"
        onPress={async () => {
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
          const result = await authService.completeSignup({
            birthdate: parsed,
            handle: handle.trim(),
            displayName: displayName.trim(),
            timezone: 'Asia/Seoul',
            consents,
          });
          if (result.ok) onDone();
          else Alert.alert('가입 실패', result.error.message);
        }}
      />
    </ScrollView>
  );
}

function PetStep({ onDone }: { onDone: (petName: string | null) => void }) {
  const [name, setName] = useState('');
  const [species, setSpecies] = useState<'dog' | 'cat'>('dog');
  const [busy, setBusy] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.stepBadge}>2 / 3</Text>
      <Text style={styles.title} testID="onboarding-pet-title">
        우리 아이를 소개해 주세요
      </Text>
      <Text style={styles.subtitle}>등록하면 종에 맞는 기본 돌봄 루틴이 준비돼요.</Text>

      <Text style={styles.label}>이름</Text>
      <TextInput
        style={styles.input}
        placeholder="몽이"
        value={name}
        onChangeText={setName}
        testID="onboarding-pet-name-input"
        accessibilityLabel="반려동물 이름"
      />

      <View style={styles.speciesRow}>
        {(['dog', 'cat'] as const).map((s) => (
          <Pressable
            key={s}
            style={[styles.speciesChip, species === s && styles.speciesChipActive]}
            onPress={() => setSpecies(s)}
            testID={`onboarding-species-${s}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: species === s }}
            accessibilityLabel={s === 'dog' ? '강아지' : '고양이'}
          >
            <Text
              style={[styles.speciesText, species === s && styles.speciesTextActive]}
            >
              {s === 'dog' ? '🐶 강아지' : '🐱 고양이'}
            </Text>
          </Pressable>
        ))}
      </View>

      <Button
        testID="onboarding-pet-submit"
        title={busy ? '등록 중…' : '등록하고 다음'}
        disabled={busy}
        onPress={async () => {
          if (!name.trim()) {
            Alert.alert('이름을 입력해 주세요');
            return;
          }
          setBusy(true);
          const result = await petService.createPet({
            name: name.trim(),
            species,
            birthdate: null,
            weight_kg: null,
            neutered: null,
          });
          setBusy(false);
          if (result.ok) onDone(result.value.name);
          else Alert.alert('등록 실패', result.error.message);
        }}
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

function ReadyStep({ petName, onStart }: { petName: string | null; onStart: () => void }) {
  return (
    <View style={[styles.container, styles.readyContainer]} testID="onboarding-ready">
      <Text style={styles.stepBadge}>3 / 3</Text>
      <Text style={styles.readyEmoji}>🐾</Text>
      <Text style={styles.title}>준비 완료!</Text>
      <Text style={styles.subtitle}>
        {petName
          ? `${petName}의 기본 루틴이 오늘 탭에 준비됐어요.\n첫 돌봄을 완료하고 포인트를 받아보세요.`
          : '오늘 탭에서 반려동물을 등록하면\n맞춤 루틴이 준비돼요.'}
      </Text>
      <Button testID="onboarding-ready-start" title="시작하기" onPress={onStart} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, gap: 8, backgroundColor: colors.bg, flexGrow: 1 },
  readyContainer: { alignItems: 'center', justifyContent: 'center' },
  stepBadge: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: colors.primary,
    marginTop: 8,
  },
  title: { fontSize: 28, fontFamily: fonts.bold, color: colors.textPrimary, marginTop: 4 },
  subtitle: {
    fontSize: 15,
    fontFamily: fonts.regular,
    color: colors.textSecondary,
    marginBottom: 24,
    lineHeight: 22,
    textAlign: 'left',
  },
  label: { fontSize: 13, fontFamily: fonts.regular, color: colors.textSecondary, marginTop: 12 },
  input: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 8,
    padding: 12,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
    backgroundColor: colors.card,
  },
  consentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  consentText: { fontSize: 14, fontFamily: fonts.regular, color: colors.textPrimary, flex: 1, marginRight: 8 },
  hint: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDisabled, marginVertical: 12 },
  speciesRow: { flexDirection: 'row', gap: 8, marginVertical: 16 },
  speciesChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
  },
  speciesChipActive: { borderColor: colors.primary, backgroundColor: colors.surfaceGreen },
  speciesText: { fontSize: 15, fontFamily: fonts.medium, color: colors.textSecondary },
  speciesTextActive: { color: colors.primaryDeep },
  skip: {
    textAlign: 'center',
    marginTop: 16,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.textDisabled,
    textDecorationLine: 'underline',
  },
  readyEmoji: { fontSize: 48, marginBottom: 8 },
  appleButton: { height: 48, marginBottom: 8 },
  // 카카오·Google은 브랜드 가이드가 색을 지정한다 — theme 토큰을 쓰지 않는 유일한 자리다.
  // 높이·라운드는 Apple 버튼(48 / 8)에 맞춰 세 버튼이 한 덩어리로 보이게 한다.
  kakaoButton: {
    height: 48,
    borderRadius: 8,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fee500',
  },
  kakaoText: { fontSize: 17, fontFamily: fonts.medium, color: 'rgba(0,0,0,0.85)' },
  googleButton: {
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#747775',
  },
  googleText: { fontSize: 17, fontFamily: fonts.medium, color: '#1f1f1f' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 14 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.cardBorder },
  dividerText: { fontSize: 12, fontFamily: fonts.regular, color: colors.textDisabled },
});

// 로컬 OTP 서버(.maestro/otp-server.py)에서 방금 발급된 코드를 받아온다.
// 사람이 메일함에서 코드를 확인하는 동작을 대신할 뿐, 앱의 인증 경로는 그대로다.
//
// 사전 조건: python3 .maestro/otp-server.py 가 떠 있어야 한다.
// 결과는 output.otp 로 흐름에 전달된다.

const response = http.get('http://127.0.0.1:8474/otp?email=' + E2E_EMAIL)

if (!response.ok) {
  throw new Error('OTP 서버 응답 실패 (' + response.status + '): ' + response.body)
}

const body = json(response.body)
if (!body.otp) {
  throw new Error('OTP를 받지 못했습니다: ' + response.body)
}

output.otp = body.otp

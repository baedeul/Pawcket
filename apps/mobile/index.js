// 앱 엔트리 — 모노레포에서 expo/AppEntry.js의 '../../App' 규약이 성립하지 않으므로 직접 등록한다.
import { registerRootComponent } from 'expo';

import App from './src/app/App';

registerRootComponent(App);

# Battle Arena 3D Models (`.glb`)

`soldier.glb` 파일을 이 폴더(`game/battle_arena/assets/models/`)에 올려두면,
게임이 자동으로 기존 절차적 캐릭터 대신 **실사형 3D `.glb` 모델 + 애니메이션**을 불러옵니다.

- 파일명: `soldier.glb`
- 권장 높이/포맷: glTF 2.0 Binary (`.glb`), Y-Up, 약 1.75m로 자동 스케일 조정됨
- 지원 애니메이션 클립 이름(대소문자 무관):
  - 대기: `idle`, `stand`, `breath`
  - 걷기: `walk`, `move`
  - 달리기: `run`, `sprint`
  - 조준/사격: `aim`, `shoot`, `fire`
- 무료 추천 소스: [Mixamo](https://www.mixamo.com/), [Sketchfab (CC0)](https://sketchfab.com/), [Quaternius](https://quaternius.com/)

파일이 없으면 오류 없이 자동으로 **PBR 텍스처가 적용된 기본 군인 모델**로 실행됩니다.

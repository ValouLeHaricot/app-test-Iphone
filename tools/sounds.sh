#!/bin/bash
# Prépare les bruitages : vrais enregistrements libres (Oculus Audio Pack 01, CC BY 4.0 ;
# Kenney Impact Sounds, CC0) → mp3 mono normalisés dans public/sfx/.
# usage: tools/sounds.sh <dossier ogg Oculus> <dossier ogg Kenney>
set -e
O=$1; K=$2; OUT=public/sfx
rm -rf $OUT; mkdir -p $OUT
n=0
conv() { # nom source [durée max] [débit]
  local name=$1 src=$2 max=${3:-6} br=${4:-80k}
  local i=$(ls $OUT/$name-*.mp3 2>/dev/null | wc -l)
  local peak=$(ffmpeg -hide_banner -i "$src" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(-\?[0-9.]*\) dB/\1/p')
  local gain=$(awk "BEGIN{printf \"%.2f\", -1 - ($peak)}")
  ffmpeg -hide_banner -loglevel error -y -i "$src" -t $max -ac 1 -ar 44100 \
    -af "silenceremove=start_periods=1:start_threshold=-50dB,volume=${gain}dB,afade=t=out:st=$(awk "BEGIN{printf \"%.2f\", $max-0.05}"):d=0.05" \
    -b:a $br "$OUT/$name-$i.mp3"
}
loop() { # boucle : pas de coupe du début, fondu aux extrémités
  local name=$1 src=$2 max=$3
  ffmpeg -hide_banner -loglevel error -y -i "$src" -t $max -ac 1 -ar 44100 -af "afade=t=in:d=1,afade=t=out:st=$(awk "BEGIN{printf \"%.2f\", $max-1.5}"):d=1.5,dynaudnorm" -b:a 56k "$OUT/$name-0.mp3"
}
for f in $O/SWSH_Swoosh_OS_0[1-6].ogg; do conv swoosh $f 0.8; done
for f in $O/WHSH_WhooshMedium_OS_0[1-3].ogg; do conv whoosh $f 0.4; done
for f in $O/WEAPSwrd_SwordClash_OS_01.ogg $O/WEAPSwrd_Sword_OS_0[12].ogg; do conv clash $f 1.8; done
for f in $O/WEAPSwrd_SwordScrape_OS_0[12].ogg; do conv scrape $f 1.3; done
for f in $O/METLImpt_MetalHitSurface_OS_0[1-5].ogg; do conv metal $f 1.2; done
for f in $K/impactPlate_heavy_00[0-4].ogg; do conv plate $f 1; done
for f in $O/FGHTImpt_PunchHarder_OS_0[1-4].ogg $O/FGHTImpt_PunchHardest_OS_01.ogg; do conv flesh $f 0.9; done
for f in $K/impactPunch_heavy_00[0-4].ogg; do conv punch $f 0.6; done
for f in $O/GORESqsh_BloodSquishSlimy_OS_0[13].ogg; do conv gore $f 1.2; done
for f in $O/GOREBone_BonesBreaking_OS_0[1-3].ogg $O/GOREBone_SkullCracking_OS_0[12].ogg; do conv bone $f 1.3; done
for f in $O/FEETHmn_ShoeConcreteWalk_OS_0[1-5].ogg; do conv step $f 0.4 64k; done
for f in $O/FEETHmn_ShoeConcreteRun_OS_0[1-5].ogg; do conv run $f 0.4 64k; done
for f in $O/FEETHmn_ShoeConcreteLand_OS_0[12].ogg; do conv land $f 0.4 64k; done
for f in $O/CLOTHMvmt_MovementWithGear_OS_0[1-4].ogg; do conv gear $f 1.1 64k; done
for f in $O/VOXMale_Male01Hurt_OS_0[1-3].ogg; do conv hurt $f 1; done
conv effort $O/VOXEfrt_Male01Effort_OS_01.ogg 0.5
conv herodeath $O/VOXMale_Male01DeathScream_OS_01.ogg 3.3
for f in $O/CREAMnstr_CreatureCreepy_OS_0[1-3].ogg; do conv ghoul $f 2.5; done
for f in $O/CREAMnstr_CreatureCreepyReverb_OS_0[1-3].ogg; do conv ghoulcry $f 3.5; done
for f in $O/CREAHmn_TrollHurt_OS_0[1-3].ogg $O/CREAHmn_TrollEffort_OS_01.ogg; do conv troll $f 0.8; done
for f in $O/CREAHmn_TrollLaugh_OS_0[1-3].ogg; do conv trollcry $f 2; done
for f in $O/CREAHmn_OgreHurt_OS_0[1-3].ogg $O/CREAHmn_OgreEffort_OS_01.ogg; do conv ogre $f 1; done
for f in $O/CREAHmn_OgreLaugh_OS_0[1-3].ogg; do conv ogrecry $f 2.2; done
for f in $O/CREAHmn_OgreDeath_OS_0[1-3].ogg; do conv ogredeath $f 2.8; done
for f in $O/CREAHmn_GiantHurt_OS_0[1-3].ogg $O/CREAHmn_GiantEffort_OS_01.ogg; do conv giant $f 3; done
for f in $O/CREAHmn_GiantLaugh_OS_0[1-3].ogg $O/VOXLaff_EvilLaugh_OS_0[1-3].ogg; do conv giantcry $f 4; done
for f in $O/CREAHmn_GiantDeathScream_OS_01.ogg $O/CREAHmn_GiantDeath_OS_0[1-3].ogg; do conv giantdeath $f 5; done
for f in $O/CHAINMvmt_ChainsCreepy_OS_0[12].ogg; do conv chains $f 4; done
conv door $O/DOORWood_FrontDoorOpen_OS_01.ogg 0.8
for f in $O/WOODFric_CreaksCreepy_OS_0[12].ogg; do conv creak $f 2.5; done
for f in $O/MECHLock_DoorUnlockKey_OS_0[12].ogg; do conv unlock $f 1.4; done
conv case $O/OBJLug_CaseOpen_OS_01.ogg 0.4
conv coin $O/OBJCoin_CoinDrop_OS_01.ogg 0.8
for f in /tmp/snd/RPG/handleCoins*.ogg; do [ -f $f ] && conv coin $f 1; done
conv anvil $O/METLImpt_HammerAnvil_OS_01.ogg 1.3
for f in $O/MAGSpel_MagicSpell_OS_0[12].ogg; do conv spell $f 3.3; done
for f in $O/MUSCStngr_VictoryOrchestral_OS_0[1-3].ogg; do conv victory $f 6; done
for f in $O/MUSCStngr_LossOrchestral_OS_0[1-3].ogg; do conv defeat $f 6; done
for f in $O/DSGNImpt_ImpactCreepyReverb_OS_0[1-3].ogg; do conv boom $f 4.3; done
for f in $K/impactBell_heavy_00[0-2].ogg; do conv bell $f 2; done
conv ui $O/UIClick_MetalConfirm_OS_01.ogg 0.5
conv uiopen $O/UIClick_MetalOpen_OS_01.ogg 0.9
conv uiback $O/UIClick_MetalBack_OS_01.ogg 0.4
conv whisper $O/VOXWhsp_WhispersCreepyReverb_OS_01.ogg 7 64k
conv groan $O/VOXMale_GroanCreepy_OS_01.ogg 5.2 64k
for f in $O/WOODFric_CreaksCreepyReverb_OS_0[12].ogg; do conv farcreak $f 5.7 64k; done
for f in $O/METLFric_ScratchCreepyReverb_OS_0[12].ogg; do conv scratch $f 4 64k; done
for f in $O/MUSCStr_StringsCreepy_OS_0[12].ogg; do conv strings $f 5.3 64k; done
loop drone $O/DSGNDron_DroneCreepy_OS_01.ogg 44
loop water $O/WATRLap_WaterLapping_LOOP_01.ogg 44
loop night $O/AMBForst_Night_LOOP_01.ogg 44
loop organ $O/MUSCKeyd_PipeOrganCreepy_OS_01.ogg 23.5
ls $OUT | sed 's/-[0-9]*\.mp3//' | sort | uniq -c | awk '{printf "%s:%s ", $2, $1}'; echo; du -sh $OUT
# Liste des sons et du nombre de variantes, lue par le jeu.
ls $OUT | grep mp3 | sed 's/-[0-9]*\.mp3//' | sort | uniq -c | awk 'BEGIN{printf "{"} {printf "%s\"%s\":%s", (NR>1?",":""), $2, $1} END{print "}"}' > $OUT/index.json

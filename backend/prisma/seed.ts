import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting NexusDeck database seed...');

  // ─────────────────────────────────────────────────────────────────────────
  //  Default Forge Preset
  //  Las reglas de Danbooru, tags baneados, razas MTG, etc. son
  //  responsabilidad del Prompt Maestro VLM que escribe el usuario.
  // ─────────────────────────────────────────────────────────────────────────
  console.log('   🎨 Seeding default Forge SD preset...');
  await prisma.forgePreset.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'Illustrious XL - MTG Proxy Default',
      isDefault: true,
      config: {
        checkpoint: 'illustriousXL_v01.safetensors',
        steps: 28,
        cfg_scale: 6.0,
        sampler_name: 'Euler a',
        scheduler: 'Karras',
        width: 832,
        height: 1216,
        clip_skip: 2,
        negative_prompt:
          'worst quality, low quality, lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, jpeg artifacts, signature, watermark, username, blurry, artist name, ugly, deformed, mutation, extra limbs',
        adetailer_face: true,
        adetailer_face_model: 'face_yolov8n.pt',
        adetailer_face_confidence: 0.3,
        adetailer_face_denoising_strength: 0.4,
        adetailer_hand: true,
        adetailer_hand_model: 'hand_yolov8n.pt',
        adetailer_hand_denoising_strength: 0.4,
      },
    },
  });
  console.log('   ✅ Default Forge preset seeded');
  console.log('\n✨ NexusDeck database seed completed!\n');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error('❌ Seed error:', e);
    await prisma.$disconnect();
    process.exit(1);
  });

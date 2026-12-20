-- Set official brand logos and primary brand colors for Bento Group brands
UPDATE "Brand"
SET "logoUrl" = '/logos/bento-kopi.png',
    "primaryColor" = '#0B6B38'
WHERE "slug" = 'bento-kopi-indonesia';

UPDATE "Brand"
SET "logoUrl" = '/logos/bento-kopi-plus.png',
    "primaryColor" = '#0B6B38'
WHERE "slug" = 'bento-kopi-plus';

UPDATE "Brand"
SET "logoUrl" = '/logos/koat-coffee.png',
    "primaryColor" = '#FF5A00'
WHERE "slug" = 'koat-coffee';

UPDATE "Brand"
SET "logoUrl" = '/logos/koat-kopi.png',
    "primaryColor" = '#0052C2'
WHERE "slug" = 'koat-kopi';

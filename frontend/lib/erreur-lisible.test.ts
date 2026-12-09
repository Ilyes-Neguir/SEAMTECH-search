import assert from 'node:assert/strict'
import test from 'node:test'

import { erreurLisible } from './erreur-lisible.ts'

test('erreur lisible : extrait le détail d’un JSON du backend', () => {
  assert.equal(erreurLisible('{"detail":"Backend non configuré"}'), 'Backend non configuré')
})

test('erreur lisible : retire le préfixe et garde le texte simple', () => {
  assert.equal(erreurLisible('Erreur : Réseau absent'), 'Réseau absent')
  assert.equal(erreurLisible('  Réseau absent  '), 'Réseau absent')
})

test('erreur lisible : gère le vide sans jeter', () => {
  assert.equal(erreurLisible(''), '')
  assert.equal(erreurLisible(null), '')
  assert.equal(erreurLisible(undefined), '')
})

test('erreur lisible : un JSON sans détail reste lisible tel quel', () => {
  assert.equal(erreurLisible('{"autre":1}'), '{"autre":1}')
  assert.equal(erreurLisible('{"detail":["premier","second"]}'), 'premier')
})

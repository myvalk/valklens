#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

/**
 * Curated ECO A00-E99 opening repertoire.
 * Each entry is replayed via chess.js so every generated FEN key is 100% legal and exact.
 */
const RAW_OPENINGS = [
  // A00-A09: Flank & Irregular Openings
  ['A00', 'Polish Opening', 'b4'],
  ['A00', 'Grob Opening', 'g4'],
  ['A00', "Sokolsky / Orangutan", 'b4 e5 Bb2'],
  ['A00', 'Hungarian Opening', 'g3'],
  ['A00', 'Van Geet Opening', 'Nc3'],
  ['A01', 'Nimzo-Larsen Attack', 'b3'],
  ['A01', 'Nimzo-Larsen: Classical', 'b3 e5 Bb2'],
  ['A01', 'Nimzo-Larsen: Modern', 'b3 d5 Bb2'],
  ['A02', "Bird's Opening", 'f4'],
  ['A02', "Bird's Opening: From's Gambit", 'f4 e5'],
  ['A03', "Bird's Opening: Dutch Variation", 'f4 d5'],
  ['A04', 'Réti Opening', 'Nf3'],
  ['A04', "King's Indian Attack", 'Nf3 d5 g3'],
  ['A05', 'Réti Opening: Symmetrical', 'Nf3 Nf6'],
  ['A06', 'Réti Opening', 'Nf3 d5'],
  ['A07', "King's Indian Attack", 'Nf3 d5 g3 Nf6 Bg2'],
  ['A08', "King's Indian Attack: French", 'Nf3 d5 g3 c5 Bg2 Nc6 O-O'],
  ['A09', 'Réti Opening: Advance', 'Nf3 d5 c4'],
  ['A09', 'Réti Opening: Accepted', 'Nf3 d5 c4 dxc4'],

  // A10-A39: English Opening
  ['A10', 'English Opening', 'c4'],
  ['A10', 'English: Anglo-Dutch', 'c4 f5'],
  ['A13', 'English Opening: Agincourt', 'c4 e6'],
  ['A15', 'English: Anglo-Indian', 'c4 Nf6'],
  ['A16', 'English: Anglo-Indian', 'c4 Nf6 Nc3'],
  ['A17', 'English: Hedgehog Setup', 'c4 Nf6 Nc3 e6'],
  ['A20', 'English: Reversed Sicilian', 'c4 e5'],
  ['A21', 'English: Reversed Sicilian', 'c4 e5 Nc3'],
  ['A22', 'English: Bremen System', 'c4 e5 Nc3 Nf6'],
  ['A25', 'English: Closed System', 'c4 e5 Nc3 Nc6'],
  ['A28', 'English: Four Knights', 'c4 e5 Nc3 Nf6 Nf3 Nc6'],
  ['A30', 'English: Symmetrical', 'c4 c5'],
  ['A34', 'English: Symmetrical', 'c4 c5 Nc3 Nc6'],
  ['A35', 'English: Four Knights Symmetrical', 'c4 c5 Nc3 Nc6 Nf3 Nf6'],

  // A40-A49: Queen's Pawn & Indian Systems
  ['A40', "Queen's Pawn Opening", 'd4'],
  ['A40', 'Modern Defense', 'd4 g6'],
  ['A40', 'Englund Gambit', 'd4 e5'],
  ['A41', "Queen's Pawn: Old Indian", 'd4 d6'],
  ['A43', 'Old Benoni', 'd4 c5'],
  ['A45', 'Trompowsky Attack', 'd4 Nf6 Bg5'],
  ['A45', 'Indian Defense', 'd4 Nf6'],
  ['A46', 'Torre Attack', 'd4 Nf6 Nf3 e6 Bg5'],
  ['A46', 'London System', 'd4 Nf6 Nf3 e6 Bf4'],
  ['A48', 'London System', 'd4 Nf6 Nf3 g6 Bf4'],
  ['A48', 'Torre Attack', 'd4 Nf6 Nf3 g6 Bg5'],
  ['A48', "East Indian Defense", 'd4 Nf6 Nf3 g6'],

  // A50-A79: Budapest, Benoni, Benko
  ['A50', 'Indian Defense', 'd4 Nf6 c4'],
  ['A51', 'Budapest Gambit', 'd4 Nf6 c4 e5'],
  ['A52', 'Budapest Gambit Accepted', 'd4 Nf6 c4 e5 dxe5 Ng4'],
  ['A53', 'Old Indian Defense', 'd4 Nf6 c4 d6'],
  ['A56', 'Benoni Defense', 'd4 Nf6 c4 c5'],
  ['A57', 'Benko Gambit', 'd4 Nf6 c4 c5 d5 b5'],
  ['A58', 'Benko Gambit Accepted', 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6'],
  ['A60', 'Modern Benoni', 'd4 Nf6 c4 c5 d5 e6'],
  ['A65', 'Modern Benoni: Main Line', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4'],
  ['A70', 'Modern Benoni: Classical', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6 Nf3 Bg7'],

  // A80-A99: Dutch Defense
  ['A80', 'Dutch Defense', 'd4 f5'],
  ['A81', 'Dutch Defense', 'd4 f5 g3'],
  ['A82', 'Dutch: Staunton Gambit', 'd4 f5 e4'],
  ['A84', 'Dutch Defense', 'd4 f5 c4'],
  ['A85', 'Dutch: Classical', 'd4 f5 c4 Nf6 Nc3'],
  ['A87', 'Dutch: Leningrad', 'd4 f5 c4 Nf6 g3 g6 Bg2 Bg7 Nf3'],
  ['A90', 'Dutch: Stonewall', 'd4 f5 c4 Nf6 g3 e6 Bg2 d5'],
  ['A96', 'Dutch: Classical Main Line', 'd4 f5 c4 Nf6 g3 e6 Bg2 Be7 Nf3 O-O O-O d6'],

  // B00-B09: Uncommon King's Pawn Responses
  ['B00', "King's Pawn Opening", 'e4'],
  ['B00', "Owen's Defense", 'e4 b6'],
  ['B00', 'Nimzowitsch Defense', 'e4 Nc6'],
  ['B01', 'Scandinavian Defense', 'e4 d5'],
  ['B01', 'Scandinavian: Main Line', 'e4 d5 exd5 Qxd5 Nc3 Qa5'],
  ['B01', 'Scandinavian: Modern', 'e4 d5 exd5 Nf6'],
  ['B02', "Alekhine's Defense", 'e4 Nf6'],
  ['B03', "Alekhine's Defense: Four Pawns", 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4'],
  ['B04', "Alekhine's Defense: Modern", 'e4 Nf6 e5 Nd5 d4 d6 Nf3'],
  ['B06', 'Modern Defense', 'e4 g6'],
  ['B06', 'Modern Defense: Standard', 'e4 g6 d4 Bg7'],
  ['B07', 'Pirc Defense', 'e4 d6'],
  ['B07', 'Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6'],
  ['B08', 'Pirc Defense: Classical', 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7'],
  ['B09', 'Pirc Defense: Austrian Attack', 'e4 d6 d4 Nf6 Nc3 g6 f4'],

  // B10-B19: Caro-Kann Defense
  ['B10', 'Caro-Kann Defense', 'e4 c6'],
  ['B10', 'Caro-Kann: Two Knights', 'e4 c6 Nc3 d5 Nf3'],
  ['B12', 'Caro-Kann Defense', 'e4 c6 d4 d5'],
  ['B12', 'Caro-Kann: Advance', 'e4 c6 d4 d5 e5'],
  ['B12', 'Caro-Kann: Advance Short', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2'],
  ['B12', 'Caro-Kann: Fantasy', 'e4 c6 d4 d5 f3'],
  ['B13', 'Caro-Kann: Exchange', 'e4 c6 d4 d5 exd5 cxd5'],
  ['B13', 'Caro-Kann: Panov-Botvinnik', 'e4 c6 d4 d5 exd5 cxd5 c4'],
  ['B14', 'Caro-Kann: Panov Attack', 'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6'],
  ['B15', 'Caro-Kann: Tartakower', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Nxf6+ exf6'],
  ['B17', 'Caro-Kann: Karpov Variation', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7'],
  ['B18', 'Caro-Kann: Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5'],
  ['B19', 'Caro-Kann: Classical Main Line', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7'],

  // B20-B99: Sicilian Defense
  ['B20', 'Sicilian Defense', 'e4 c5'],
  ['B21', 'Sicilian: Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3'],
  ['B21', 'Sicilian: Grand Prix Attack', 'e4 c5 Nc3 Nc6 f4'],
  ['B22', 'Sicilian: Alapin', 'e4 c5 c3'],
  ['B22', 'Sicilian: Alapin', 'e4 c5 c3 Nf6'],
  ['B22', 'Sicilian: Alapin', 'e4 c5 c3 d5'],
  ['B23', 'Sicilian: Closed', 'e4 c5 Nc3'],
  ['B23', 'Sicilian: Closed', 'e4 c5 Nc3 Nc6'],
  ['B27', 'Sicilian Defense', 'e4 c5 Nf3'],
  ['B27', 'Sicilian: Hyperaccelerated Dragon', 'e4 c5 Nf3 g6'],
  ['B30', 'Sicilian: Old Sicilian', 'e4 c5 Nf3 Nc6'],
  ['B30', 'Sicilian: Rossolimo', 'e4 c5 Nf3 Nc6 Bb5'],
  ['B32', 'Sicilian: Open', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4'],
  ['B32', 'Sicilian: Kalashnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5'],
  ['B33', 'Sicilian: Sveshnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'],
  ['B34', 'Sicilian: Accelerated Dragon', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6'],
  ['B36', 'Sicilian: Maroczy Bind', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4'],
  ['B40', 'Sicilian: French Variation', 'e4 c5 Nf3 e6'],
  ['B41', 'Sicilian: Kan', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6'],
  ['B45', 'Sicilian: Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3'],
  ['B47', 'Sicilian: Taimanov Bastrikov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7'],
  ['B50', 'Sicilian Defense', 'e4 c5 Nf3 d6'],
  ['B51', 'Sicilian: Moscow Variation', 'e4 c5 Nf3 d6 Bb5+'],
  ['B54', 'Sicilian: Open', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4'],
  ['B56', 'Sicilian: Classical', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3'],
  ['B60', 'Sicilian: Richter-Rauzer', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5'],
  ['B70', 'Sicilian: Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'],
  ['B76', 'Sicilian: Yugoslav Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6'],
  ['B80', 'Sicilian: Scheveningen', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6'],
  ['B80', 'Sicilian: English Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 Be3'],
  ['B90', 'Sicilian: Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],
  ['B90', 'Sicilian: Najdorf English Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3'],
  ['B92', 'Sicilian: Najdorf Opocensky', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2'],
  ['B94', 'Sicilian: Najdorf Bg5', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5'],
  ['B96', 'Sicilian: Najdorf Main Line', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4'],

  // C00-C19: French Defense
  ['C00', 'French Defense', 'e4 e6'],
  ['C00', 'French Defense', 'e4 e6 d4 d5'],
  ['C01', 'French: Exchange', 'e4 e6 d4 d5 exd5 exd5'],
  ['C02', 'French: Advance', 'e4 e6 d4 d5 e5'],
  ['C02', 'French: Advance Main Line', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3'],
  ['C03', 'French: Tarrasch', 'e4 e6 d4 d5 Nd2'],
  ['C05', 'French: Tarrasch Closed', 'e4 e6 d4 d5 Nd2 Nf6'],
  ['C07', 'French: Tarrasch Open', 'e4 e6 d4 d5 Nd2 c5'],
  ['C10', 'French: Rubinstein', 'e4 e6 d4 d5 Nc3 dxe4'],
  ['C11', 'French: Classical', 'e4 e6 d4 d5 Nc3 Nf6'],
  ['C11', 'French: Steinitz', 'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7'],
  ['C13', 'French: Classical Bg5', 'e4 e6 d4 d5 Nc3 Nf6 Bg5'],
  ['C15', 'French: Winawer', 'e4 e6 d4 d5 Nc3 Bb4'],
  ['C18', 'French: Winawer Main Line', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3'],

  // C20-C59: Open Games (1. e4 e5)
  ['C20', "King's Pawn Game", 'e4 e5'],
  ['C21', 'Center Game', 'e4 e5 d4 exd4'],
  ['C21', 'Danish Gambit', 'e4 e5 d4 exd4 c3'],
  ['C23', "Bishop's Opening", 'e4 e5 Bc4'],
  ['C25', 'Vienna Game', 'e4 e5 Nc3'],
  ['C26', 'Vienna Game: Falkbeer', 'e4 e5 Nc3 Nf6'],
  ['C29', 'Vienna Gambit', 'e4 e5 Nc3 Nf6 f4'],
  ['C30', "King's Gambit", 'e4 e5 f4'],
  ['C31', "King's Gambit: Falkbeer Countergambit", 'e4 e5 f4 d5'],
  ['C33', "King's Gambit Accepted", 'e4 e5 f4 exf4'],
  ['C36', "King's Gambit: Modern", 'e4 e5 f4 exf4 Nf3 d5'],
  ['C40', "King's Knight Opening", 'e4 e5 Nf3'],
  ['C41', 'Philidor Defense', 'e4 e5 Nf3 d6'],
  ['C42', "Petroff's Defense", 'e4 e5 Nf3 Nf6'],
  ['C42', "Petroff's Defense: Classical", 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4'],
  ['C43', "Petroff's Defense: Steinitz", 'e4 e5 Nf3 Nf6 d4'],
  ['C44', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4'],
  ['C44', 'Ponziani Opening', 'e4 e5 Nf3 Nc6 c3'],
  ['C45', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'],
  ['C45', 'Scotch: Classical', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5'],
  ['C45', 'Scotch: Schmidt', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6'],
  ['C46', 'Three Knights Opening', 'e4 e5 Nf3 Nc6 Nc3'],
  ['C47', 'Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6'],
  ['C48', 'Four Knights: Spanish', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5'],
  ['C50', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4'],
  ['C50', 'Italian: Giuoco Piano', 'e4 e5 Nf3 Nc6 Bc4 Bc5'],
  ['C50', 'Italian: Hungarian Defense', 'e4 e5 Nf3 Nc6 Bc4 Be7'],
  ['C51', 'Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4'],
  ['C53', 'Italian: Giuoco Piano Main', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3'],
  ['C54', 'Italian: Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3'],
  ['C55', 'Two Knights Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6'],
  ['C57', 'Two Knights: Fried Liver Setup', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'],
  ['C58', 'Two Knights: Polerio Defense', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5'],

  // C60-C99: Ruy Lopez (Spanish Game)
  ['C60', 'Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5'],
  ['C65', 'Ruy Lopez: Berlin Defense', 'e4 e5 Nf3 Nc6 Bb5 Nf6'],
  ['C67', 'Ruy Lopez: Berlin Endgame', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8'],
  ['C68', 'Ruy Lopez: Exchange', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'],
  ['C70', 'Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4'],
  ['C78', 'Ruy Lopez: Morphy Defense', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'],
  ['C80', 'Ruy Lopez: Open', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4'],
  ['C84', 'Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
  ['C88', 'Ruy Lopez: Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O'],
  ['C89', 'Ruy Lopez: Marshall Attack', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5'],
  ['C92', 'Ruy Lopez: Zaitsev / Closed', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3'],
  ['C96', 'Ruy Lopez: Chigorin', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5'],

  // D00-D69: Closed Games & Queen's Gambit
  ['D00', "Queen's Pawn Game", 'd4 d5'],
  ['D00', 'Blackmar-Diemer Gambit', 'd4 d5 e4'],
  ['D00', 'London System', 'd4 d5 Bf4'],
  ['D00', 'Jobava London', 'd4 d5 Nc3 Nf6 Bf4'],
  ['D02', 'London System', 'd4 d5 Nf3 Nf6 Bf4'],
  ['D03', 'Torre Attack', 'd4 d5 Nf3 Nf6 Bg5'],
  ['D04', 'Colle System', 'd4 d5 Nf3 Nf6 e3'],
  ['D06', "Queen's Gambit", 'd4 d5 c4'],
  ['D07', "Queen's Gambit: Chigorin", 'd4 d5 c4 Nc6'],
  ['D08', 'Albin Countergambit', 'd4 d5 c4 e5'],
  ['D10', 'Slav Defense', 'd4 d5 c4 c6'],
  ['D11', 'Slav Defense', 'd4 d5 c4 c6 Nf3 Nf6'],
  ['D12', 'Slav: Quiet Variation', 'd4 d5 c4 c6 Nf3 Nf6 e3 Bf5'],
  ['D13', 'Slav: Exchange', 'd4 d5 c4 c6 Nf3 Nf6 cxd5 cxd5'],
  ['D15', 'Slav Defense: Main Line', 'd4 d5 c4 c6 Nf3 Nf6 Nc3'],
  ['D17', 'Slav: Czech Variation', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5'],
  ['D20', "Queen's Gambit Accepted", 'd4 d5 c4 dxc4'],
  ['D25', "Queen's Gambit Accepted", 'd4 d5 c4 dxc4 Nf3 Nf6 e3'],
  ['D30', "Queen's Gambit Declined", 'd4 d5 c4 e6'],
  ['D31', "QGD: Queen's Knight", 'd4 d5 c4 e6 Nc3'],
  ['D32', 'Tarrasch Defense', 'd4 d5 c4 e6 Nc3 c5'],
  ['D35', 'QGD: Exchange', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5'],
  ['D37', 'QGD: Classical', 'd4 d5 c4 e6 Nc3 Nf6 Nf3'],
  ['D38', 'QGD: Ragozin Defense', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Bb4'],
  ['D43', 'Semi-Slav Defense', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6'],
  ['D45', 'Semi-Slav: Meran Setup', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6 e3 Nbd7'],
  ['D46', 'Semi-Slav: Main Line', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6 e3 Nbd7 Bd3'],
  ['D47', 'Semi-Slav: Meran', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 c6 e3 Nbd7 Bd3 dxc4 Bxc4 b5'],
  ['D52', 'QGD: Cambridge Springs', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 e3 c6 Nf3 Qa5'],
  ['D53', 'QGD: Orthodox', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7'],
  ['D58', 'QGD: Tartakower Defense', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6'],
  ['D63', 'QGD: Orthodox Main Line', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 Nbd7 Rc1'],

  // D70-D99: Grünfeld Defense
  ['D70', 'Neo-Grünfeld Defense', 'd4 Nf6 c4 g6 g3 d5'],
  ['D80', 'Grünfeld Defense', 'd4 Nf6 c4 g6 Nc3 d5'],
  ['D85', 'Grünfeld: Exchange', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7'],
  ['D90', 'Grünfeld: Three Knights', 'd4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7'],
  ['D97', 'Grünfeld: Russian System', 'd4 Nf6 c4 g6 Nc3 d5 Nf3 Bg7 Qb3'],

  // E00-E59: Catalan, Bogo-Indian, Queen's Indian, Nimzo-Indian
  ['E00', 'Catalan Opening', 'd4 Nf6 c4 e6 g3'],
  ['E01', 'Catalan Opening', 'd4 Nf6 c4 e6 g3 d5 Bg2'],
  ['E04', 'Catalan: Open', 'd4 Nf6 c4 e6 g3 d5 Bg2 dxc4 Nf3'],
  ['E06', 'Catalan: Closed', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3'],
  ['E11', 'Bogo-Indian Defense', 'd4 Nf6 c4 e6 Nf3 Bb4+'],
  ['E12', "Queen's Indian Defense", 'd4 Nf6 c4 e6 Nf3 b6'],
  ['E15', "Queen's Indian: Fianchetto", 'd4 Nf6 c4 e6 Nf3 b6 g3'],
  ['E17', "Queen's Indian: Classical", 'd4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7'],
  ['E20', 'Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4'],
  ['E21', 'Nimzo-Indian: Three Knights', 'd4 Nf6 c4 e6 Nc3 Bb4 Nf3'],
  ['E24', 'Nimzo-Indian: Sämisch', 'd4 Nf6 c4 e6 Nc3 Bb4 a3 Bxc3+ bxc3'],
  ['E32', 'Nimzo-Indian: Classical', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2'],
  ['E41', 'Nimzo-Indian: Hübner', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 c5'],
  ['E46', 'Nimzo-Indian: Rubinstein', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O'],
  ['E54', 'Nimzo-Indian: Gligoric / Main', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O'],

  // E60-E99: King's Indian Defense
  ['E60', "King's Indian Defense", 'd4 Nf6 c4 g6'],
  ['E61', "King's Indian Defense", 'd4 Nf6 c4 g6 Nc3'],
  ['E62', "King's Indian: Fianchetto", 'd4 Nf6 c4 g6 Nc3 Bg7 Nf3 d6 g3'],
  ['E70', "King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6'],
  ['E73', "King's Indian: Averbakh", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Be2 O-O Bg5'],
  ['E76', "King's Indian: Four Pawns Attack", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4'],
  ['E80', "King's Indian: Sämisch", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3'],
  ['E90', "King's Indian: Classical", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O'],
  ['E92', "King's Indian: Petrosian / Classical", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5'],
  ['E97', "King's Indian: Mar del Plata", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6'],
];

const seen = new Map();

for (const [eco, name, movesStr] of RAW_OPENINGS) {
  const chess = new Chess();
  const tokens = movesStr.trim().split(/\s+/);
  for (const san of tokens) {
    const res = chess.move(san);
    if (!res) {
      throw new Error(`Illegal SAN "${san}" in [${eco}] ${name} ("${movesStr}")`);
    }
  }
  const parts = chess.fen().split(' ');
  const key = `${parts[0]} ${parts[1]}`;
  // Later more specific entries overwrite only if different; preserve first canonical match
  if (!seen.has(key)) {
    seen.set(key, { eco, name });
  }
}

const entries = [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0]));
console.log(`Validated ${RAW_OPENINGS.length} lines -> ${entries.length} unique ECO positions.`);

// 1. Write packages/core/src/openingsData.ts
const tsLines = [
  '// Auto-generated by scripts/generate-eco-openings.mjs — do not edit by hand.',
  'export interface OpeningInfo {',
  '  eco: string;',
  '  name: string;',
  '}',
  '',
  '/** Map from "<piecePlacement> <turn>" (first 2 FEN fields) to ECO code & name. */',
  'export const ECO_OPENINGS: Readonly<Record<string, readonly [string, string]>> = {',
  ...entries.map(
    ([key, { eco, name }]) => `  ${JSON.stringify(key)}: [${JSON.stringify(eco)}, ${JSON.stringify(name)}],`
  ),
  '};',
  '',
];
fs.writeFileSync(path.join(rootDir, 'packages/core/src/openingsData.ts'), tsLines.join('\n'), 'utf8');

// 2. Write apps/ios/ValkLensCore/Sources/ValkLensCore/OpeningsData.swift
const swiftEscape = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const swiftLines = [
  '// Auto-generated by scripts/generate-eco-openings.mjs — do not edit by hand.',
  'import Foundation',
  '',
  'public struct OpeningInfo: Equatable, Hashable, Sendable {',
  '    public let eco: String',
  '    public let name: String',
  '',
  '    public init(eco: String, name: String) {',
  '        self.eco = eco',
  '        self.name = name',
  '    }',
  '',
  '    public var displayLabel: String {',
  '        "\\(eco) · \\(name)"',
  '    }',
  '}',
  '',
  'public enum ECOOpenings {',
  '    /// Map from "<piecePlacement> <turn>" (first 2 FEN fields) to ECO opening info.',
  '    public static let table: [String: OpeningInfo] = [',
  ...entries.map(
    ([key, { eco, name }]) =>
      `        "${swiftEscape(key)}": OpeningInfo(eco: "${swiftEscape(eco)}", name: "${swiftEscape(name)}"),`
  ),
  '    ]',
  '',
  '    public static func lookup(fen: String) -> OpeningInfo? {',
  '        let parts = fen.trimmingCharacters(in: .whitespacesAndNewlines).split(whereSeparator: { $0.isWhitespace })',
  '        guard parts.count >= 2 else { return nil }',
  '        return table["\\(parts[0]) \\(parts[1])"]',
  '    }',
  '',
  '    public static func lookup(timeline: GameTimeline) -> OpeningInfo? {',
  '        for idx in stride(from: timeline.currentIndex, through: 0, by: -1) {',
  '            let fen = idx == 0 ? timeline.initialFEN : timeline.moves[idx - 1].fen',
  '            if let match = lookup(fen: fen) {',
  '                return match',
  '            }',
  '        }',
  '        return nil',
  '    }',
  '}',
  '',
];
fs.writeFileSync(
  path.join(rootDir, 'apps/ios/ValkLensCore/Sources/ValkLensCore/OpeningsData.swift'),
  swiftLines.join('\n'),
  'utf8'
);

console.log('Generated packages/core/src/openingsData.ts and apps/ios/ValkLensCore/Sources/ValkLensCore/OpeningsData.swift');
